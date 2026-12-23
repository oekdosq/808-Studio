# 808 Studio Cloudflare MCP Relay

Cloudflare Workers + D1 deployment for the 808 Studio MCP relay. The original Vercel implementation remains available; this is a separate runtime adapter.

## What it provides

- `POST/DELETE /api/register`: register or remove the Android app's HTTPS tunnel.
- `GET/POST/DELETE /api/mcp/:key` and `/mcp/:key`: Streamable HTTP MCP proxy with SSE streaming and session headers.
- `GET /api/gpt/openapi.json`: OpenAPI 3.1 schema for the Connect Code bridge.
- `POST /api/gpt/call` and `/api/gpt/tools`: list and invoke MCP tools.
- `GET /health`: D1 health check.

Tunnel registrations expire after 24 hours and are persisted in D1. The Worker does not use process memory as its source of truth.

## Deploy from a phone

1. Create a Cloudflare account and open **Workers & Pages**.
2. Create a D1 database named `808-studio-mcp`.
3. Copy its database ID into `mcp-relay/wrangler.toml`, replacing `REPLACE_WITH_YOUR_D1_DATABASE_ID`.
4. In a local terminal with Node.js installed, run:

```sh
cd mcp-relay
npm install
npx wrangler login
npx wrangler d1 migrations apply 808-studio-mcp --remote
npx wrangler deploy
```

Alternatively, connect the GitHub repository to Cloudflare Workers Builds and set the root directory to `mcp-relay`; use `npx wrangler deploy` as the deploy command. Run the D1 migration once before enabling the Worker.

5. Verify `https://YOUR-WORKER.workers.dev/health` returns `{"ok":true,...}`.
6. In 808 Studio Android, set **MCP Settings → Relay URL** to the Worker origin, without a trailing path.
7. Toggle MCP off and on once so the app registers its current tunnel with the new relay.

For ChatGPT Custom GPT Actions, import `https://YOUR-WORKER.workers.dev/api/gpt/openapi.json`. For a direct MCP client, use `https://YOUR-WORKER.workers.dev/api/mcp/YOUR_CONNECT_CODE`.

## Security notes

- Connect codes are validated as 32–128 URL-safe characters.
- Tunnel URLs must be HTTPS, cannot contain embedded credentials, and obvious localhost/private IP and internal hostnames are rejected.
- Keep Connect Codes and upstream bearer tokens private. Do not paste them into public issues or commit them.
- Use Cloudflare D1 binding `DB`; do not configure secrets in source control.

## Local checks

```sh
npm run typecheck
npm run typecheck:worker
```

The Cloudflare Worker cannot be considered deployed until the D1 database is created, its ID is configured, the migration is applied, and the live health endpoint is checked.
