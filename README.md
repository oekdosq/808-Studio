# STUDIO 808

STUDIO 808 is an Android-focused branded build of [Rustudio](https://github.com/rustudio-org/rustudio), a Roblox place/model editor written in Rust.

## Android build source

- Upstream: https://github.com/rustudio-org/rustudio
- Pinned source: `v0.11.4`
- License: GPL-3.0-only
- Target: Android ARM64 (`aarch64-linux-android`)

The Android workflow currently checks out the pinned upstream source, applies the STUDIO 808 app label and launcher icon, builds the native Android APK with the upstream build script, verifies it, and publishes the APK as a GitHub prerelease. The next migration stage is bringing the complete app source into this repository so the project no longer depends on a branding-only wrapper.

## Cloudflare MCP infrastructure

The repository now contains the Cloudflare Workers relay source and D1 migration under `mcp-relay/`.

- Worker: `mcp-relay/cloudflare/worker.ts`
- Wrangler config: `mcp-relay/wrangler.toml`
- D1 database: `808-studio-mcp`
- D1 migration: `mcp-relay/cloudflare/migrations/0001_create_tunnels.sql`
- Worker endpoint previously provisioned: `https://808-studio-mcp.tughjh15.workers.dev`

The relay provides tunnel registration, Streamable HTTP MCP proxying, a health endpoint, and a Connect Code/OpenAPI bridge. Tunnel registrations expire after 24 hours and are stored in D1.

The Cloudflare workflow type-checks the Worker. To enable automatic deployment, configure the repository variable `CLOUDFLARE_DEPLOY_ENABLED=true` and repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. The deploy job applies D1 migrations and deploys the Worker. Do not commit API tokens or MCP Connect Codes.

**Deployment status is not assumed from source presence.** The previously provisioned Worker returned Cloudflare Error 1101 during earlier checks; it must pass `/health` and `/api/gpt/openapi.json` checks before being treated as operational.

## Device focus

The first target is Android ARM64 devices, including PowerVR-based phones. Upstream v0.11.4 includes Android thermal/ADPF scaling, Vulkan/GLES compatibility work, renderer memory reductions, and mobile input fixes. Device-specific stability still needs testing on real hardware.

## Important

STUDIO 808 is an independent branded build, not an official Roblox product and not an official Rustudio release. Upstream copyright and GPL-3.0 notices are retained. The workflow and branding modifications in this repository are part of the corresponding build source.
