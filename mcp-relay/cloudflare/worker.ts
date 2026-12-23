export interface Env { DB: D1Database }

type Tunnel = { tunnel_url: string; token: string | null; updated_at: number; expires_at: number };
const TTL = 86400;
const KEY = /^[A-Za-z0-9_-]{32,128}$/;
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, Accept, Mcp-Session-Id, Last-Event-ID, MCP-Protocol-Version",
  "Access-Control-Expose-Headers": "Mcp-Session-Id, Content-Type, MCP-Protocol-Version",
};

function json(data: unknown, status = 200, headers: HeadersInit = {}) {
  const h = new Headers(cors);
  h.set("Content-Type", "application/json; charset=utf-8");
  new Headers(headers).forEach((v, k) => h.set(k, v));
  return new Response(JSON.stringify(data), { status, headers: h });
}
function validKey(value: unknown): value is string {
  return typeof value === "string" && KEY.test(value.trim());
}
function validTunnel(value: unknown): value is string {
  if (typeof value !== "string" || !value.trim() || value.length > 2048) return false;
  try {
    const u = new URL(value);
    if (u.protocol !== "https:" || u.username || u.password) return false;
    const host = u.hostname.toLowerCase().replace(/\.$/, "");
    if (!host.includes(".") || host === "localhost" || host.endsWith(".localhost") ||
      host.endsWith(".local") || host.endsWith(".internal") || host.endsWith(".home.arpa")) return false;
    if (/^(\d{1,3}\.){3}\d{1,3}$/.test(host)) {
      const [a,b,c,d] = host.split(".").map(Number);
      if ([a,b,c,d].some(n => n > 255) || a === 0 || a === 10 || a === 127 ||
        (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
        (a === 198 && (b === 18 || b === 19)) || a >= 224) return false;
    }
    if (host.startsWith("[") && (host.includes("::1") || host.startsWith("[fc") ||
      host.startsWith("[fd") || host.startsWith("[fe8") || host.startsWith("[fe9") ||
      host.startsWith("[fea") || host.startsWith("[feb") || host.startsWith("[ff"))) return false;
    return true;
  } catch { return false; }
}
async function bodyJson(req: Request): Promise<Record<string, unknown>> {
  try { const x = await req.json(); return x && typeof x === "object" && !Array.isArray(x) ? x as Record<string, unknown> : {}; }
  catch { return {}; }
}
async function getTunnel(env: Env, key: string): Promise<Tunnel | null> {
  return env.DB.prepare("SELECT tunnel_url, token, updated_at, expires_at FROM tunnels WHERE key = ? AND expires_at > ?")
    .bind(key, Math.floor(Date.now()/1000)).first<Tunnel>();
}
function openApi(base: string) {
  return {
    openapi: "3.1.0",
    info: { title: "808 Studio Companion", version: "1.0.0", description: "Connect Code bridge for a live 808 Studio Android MCP server." },
    servers: [{ url: base }],
    paths: {
      "/api/gpt/tools": { post: { operationId: "listTools", summary: "List available 808 Studio tools", requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["connectCode"], properties: { connectCode: { type: "string" }, action: { type: "string", enum: ["list_tools"] } } } } } }, responses: { "200": { description: "Available tools" }, "503": { description: "Studio offline" } } } },
      "/api/gpt/call": { post: { operationId: "callTool", summary: "Call an 808 Studio MCP tool", requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["connectCode", "toolName"], properties: { connectCode: { type: "string" }, action: { type: "string", enum: ["call_tool", "list_tools"] }, toolName: { type: "string" }, arguments: { type: "object", additionalProperties: true } } } } } }, responses: { "200": { description: "Tool result" }, "503": { description: "Studio offline" } } } }
    }
  };
}
async function rpc(url: string, token: string | null, payload: unknown, session?: string) {
  const headers = new Headers({ "Content-Type": "application/json", Accept: "application/json, text/event-stream", "bypass-tunnel-reminder": "true" });
  if (token) headers.set("Authorization", "Bearer " + token);
  if (session) headers.set("Mcp-Session-Id", session);
  const r = await fetch(url, { method: "POST", headers, body: JSON.stringify(payload), redirect: "follow", signal: AbortSignal.timeout(55000) });
  const text = await r.text();
  let parsed: any = null;
  if (text.trim()) {
    if ((r.headers.get("content-type") || "").includes("text/event-stream")) {
      for (const block of text.split(/\r?\n\r?\n/)) {
        const data = block.split(/\r?\n/).filter(x => x.startsWith("data:")).map(x => x.slice(5).trim()).join("\n");
        try { const p = JSON.parse(data); if (p.id === 1 || p.id === 2) parsed = p; } catch {}
      }
    } else { try { parsed = JSON.parse(text); } catch {} }
  }
  return { response: r, parsed, session: r.headers.get("mcp-session-id") || session };
}
async function gptCall(req: Request, env: Env, base: string) {
  const b = await bodyJson(req);
  const key = b.connectCode;
  if (!validKey(key)) return json({ ok: false, error: "Invalid connectCode: must be 32-128 URL-safe characters." }, 400);
  const action = b.action ?? (new URL(req.url).pathname.endsWith("/tools") ? "list_tools" : "call_tool");
  if (action !== "list_tools" && action !== "call_tool") return json({ ok: false, error: "action must be list_tools or call_tool." }, 400);
  if (action === "call_tool" && (typeof b.toolName !== "string" || !b.toolName.trim())) return json({ ok: false, error: "toolName is required." }, 400);
  if (b.arguments !== undefined && (!b.arguments || typeof b.arguments !== "object" || Array.isArray(b.arguments))) return json({ ok: false, error: "arguments must be an object." }, 400);
  const rec = await getTunnel(env, key.trim());
  if (!rec) return json({ ok: false, error: "808 Studio is offline. Open the app and toggle MCP ON." }, 503);
  try {
    const init = await rpc(rec.tunnel_url, rec.token, { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "808-studio-gpt-bridge", version: "1.0.0" } } });
    if (!init.response.ok || !init.parsed?.result) return json({ ok: false, error: init.parsed?.error?.message || "MCP initialize failed." }, 502);
    const sid = init.session;
    await rpc(rec.tunnel_url, rec.token, { jsonrpc: "2.0", method: "notifications/initialized" }, sid).catch(() => null);
    const listing = action === "list_tools";
    const result = await rpc(rec.tunnel_url, rec.token, { jsonrpc: "2.0", id: 2, method: listing ? "tools/list" : "tools/call", params: listing ? {} : { name: (b.toolName as string).trim(), arguments: b.arguments || {} } }, sid);
    if (!result.parsed?.result) return json({ ok: false, error: result.parsed?.error?.message || "Unexpected MCP response." }, 502);
    if (listing) return json({ ok: true, tools: result.parsed.result.tools || [] });
    return json({ ok: true, toolName: b.toolName, isError: Boolean(result.parsed.result.isError), content: result.parsed.result.content || [], ...(result.parsed.result.structuredContent !== undefined ? { structuredContent: result.parsed.result.structuredContent } : {}) });
  } catch (e) { return json({ ok: false, error: "Could not reach 808 Studio: " + (e instanceof Error ? e.message : "upstream error") }, 503); }
}
export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url), path = url.pathname;
    const base = url.origin;
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (path === "/health" || path === "/api/health") {
      try { await env.DB.prepare("SELECT 1").first(); return json({ ok: true, service: "808-studio-mcp-relay", storage: "cloudflare-d1" }); }
      catch { return json({ ok: false, error: "D1 unavailable" }, 503); }
    }
    if (path === "/api/register" && req.method === "POST") {
      const b = await bodyJson(req);
      if (!validKey(b.key)) return json({ ok: false, error: "key must be 32-128 URL-safe characters." }, 400);
      if (!validTunnel(b.tunnelUrl)) return json({ ok: false, error: "tunnelUrl must be a public HTTPS URL (no localhost/private hosts or embedded credentials)." }, 400);
      if (b.token !== undefined && b.token !== null && b.token !== "" && (typeof b.token !== "string" || b.token.trim().length > 512)) return json({ ok: false, error: "token must be a string up to 512 characters." }, 400);
      const now = Math.floor(Date.now()/1000);
      await env.DB.prepare("INSERT INTO tunnels (key,tunnel_url,token,updated_at,expires_at) VALUES (?,?,?,?,?) ON CONFLICT(key) DO UPDATE SET tunnel_url=excluded.tunnel_url, token=excluded.token, updated_at=excluded.updated_at, expires_at=excluded.expires_at")
        .bind(b.key.trim(), new URL(b.tunnelUrl as string).toString(), typeof b.token === "string" && b.token.trim() ? b.token.trim() : null, now, now + TTL).run();
      return json({ ok: true, permanentMcpUrl: base + "/api/mcp/" + b.key.trim(), gptEndpoint: base + "/api/gpt/call", gptOpenApiUrl: base + "/api/gpt/openapi.json", storage: "cloudflare-d1", ttlSeconds: TTL });
    }
    if (path === "/api/register" && req.method === "DELETE") {
      const b = await bodyJson(req), key = b.key ?? url.searchParams.get("key");
      if (!validKey(key)) return json({ ok: false, error: "key must be 32-128 URL-safe characters." }, 400);
      const r = await env.DB.prepare("DELETE FROM tunnels WHERE key = ?").bind(key.trim()).run();
      return json({ ok: true, deleted: (r.meta.changes || 0) > 0 });
    }
    if ((path === "/api/gpt/openapi.json" || path === "/openapi.json") && req.method === "GET") return json(openApi(base), 200, { "Cache-Control": "public, max-age=60" });
    if ((path === "/api/gpt/call" || path === "/api/gpt/tools") && req.method === "POST") return gptCall(req, env, base);
    const m = path.match(/^\/(?:api\/)?mcp\/([^/]+)$/);
    if (m) {
      const key = m[1];
      if (!validKey(key)) return json({ jsonrpc: "2.0", id: null, error: { code: -32602, message: "Invalid MCP key." } }, 400);
      if (!["GET", "POST", "DELETE"].includes(req.method)) return json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Method not allowed." } }, 405);
      const rec = await getTunnel(env, key);
      if (!rec) return json({ jsonrpc: "2.0", id: null, error: { code: -32001, message: "808 Studio is offline. Open the app and toggle MCP ON." } }, 503);
      const target = new URL(rec.tunnel_url);
      url.searchParams.forEach((v, k) => { if (k !== "key") target.searchParams.append(k, v); });
      const headers = new Headers({ "bypass-tunnel-reminder": "true" });
      for (const h of ["content-type", "accept", "mcp-session-id", "last-event-id", "mcp-protocol-version"]) { const v = req.headers.get(h); if (v) headers.set(h, v); }
      const auth = req.headers.get("authorization"); if (auth) headers.set("authorization", auth); else if (rec.token) headers.set("authorization", "Bearer " + rec.token);
      try {
        const upstream = await fetch(target, { method: req.method, headers, body: req.method === "GET" || req.method === "HEAD" ? undefined : req.body, redirect: "follow", signal: AbortSignal.timeout(55000) });
        const out = new Headers(cors);
        for (const h of ["content-type", "mcp-session-id", "mcp-protocol-version", "allow", "www-authenticate", "cache-control"]) { const v = upstream.headers.get(h); if (v) out.set(h, v); }
        if ((upstream.headers.get("content-type") || "").includes("text/event-stream")) { out.set("Cache-Control", "no-cache, no-transform"); out.set("X-Accel-Buffering", "no"); }
        if ([502,503,504].includes(upstream.status) && !(upstream.headers.get("content-type") || "").includes("application/json")) return json({ jsonrpc: "2.0", id: null, error: { code: -32002, message: "The 808 Studio tunnel is temporarily unavailable." } }, 503);
        return new Response(upstream.body, { status: upstream.status, headers: out });
      } catch (e) { return json({ jsonrpc: "2.0", id: null, error: { code: -32002, message: "Could not reach 808 Studio tunnel: " + (e instanceof Error ? e.message : "upstream error") } }, 503); }
    }
    return json({ ok: false, error: "Not found." }, 404);
  }
};
