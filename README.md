# FAULTLINE

**Your architecture docs promise 99.99% uptime. Break one slow dependency and watch Checkout crash in 14 seconds.**

Pick one of 4 production service maps, or paste any public architecture doc, OpenAPI spec, or GitHub README via Firecrawl. Take a dependency offline or add latency, watch retries snowball across the service graph, then turn on circuit breakers and compare before vs. after uptime.

**[Live App](https://curious-ptarmigan-278.convex.site)** · **[Watch Demo (2:33)](https://youtu.be/7ZhF3mh1S9c)** · Apache-2.0 · Build Break Week 3 + Grand Prize

![FAULTLINE live outage simulator](public/og-image.png)

| Scenario (Global Checkout Mesh, claimed 99.99% SLA) | Without protections | With circuit breakers + retry cap |
|---|---|---|
| Redis cache slows down or goes offline | Retry storm cascades to Checkout & Gateway in 14 s | Circuit breaker trips; Checkout holds uptime |
| Live multiplayer GameDay rooms | Synced via Convex realtime queries (`?room=XXXX`) | Shared before/after SLA proof certificate |

## 5-Partner Authentic Stack (€0 Cost)

1. **Convex (Core Realtime Engine + 4 Official Components):**
   - `@convex-dev/static-hosting` — Serves the compiled React + Three.js studio directly from `*.convex.site`.
   - `@convex-dev/rate-limiter` — Token-bucket protection on Firecrawl scrapes, voice commands, and drill triggers.
   - `@convex-dev/aggregate` — `TableAggregate` tracking global resilience certificates and cumulative downtime prevented.
   - `@convex-dev/workpool` — Retrying background pool for Firecrawl architecture scrapes.
   - Realtime multiplayer GameDay rooms (`?room=XXXX`), scheduled server-side cascade ticks (`ctx.scheduler.runAfter`), HTTP API (`/api/health`, `/api/certificate/:id`, `/api/probe`), full-text search index, and daily cleanup cron.
2. **Firecrawl (`@mendable/firecrawl-js`):** SSRF-guarded live URL ingestion (`convex/firecrawl.ts`) with 24h Convex cache that extracts services, protocols, and claimed SLAs into playable 3D meshes.
3. **Sentry (`@sentry/react` + Envelope Action):** Structured cascade breadcrumbs (`fault.injected`, `retry.storm`, `breaker.tripped`, `sla.breached`) and correlated fault traces tagged with `faultline.drill_id`, `origin_node`, and `cascade_depth`.
4. **AssemblyAI (`assemblyai`):** Voice Incident Commander (`convex/voice.ts`) parsing spoken or typed orders (*"Kill Redis"*, *"Inject 1200ms latency on Fraud"*, *"Arm circuit breaker on Checkout"*, *"Harden all"*) into live room mutations.
5. **WorkOS (`@workos-inc/authkit-react`):** Optional AuthKit org SSO (`convex/auth.config.ts`, `src/lib/workos.tsx`) for saving private team topologies while keeping the 1-click playground 100% open with zero login friction.

## Local Development & Verification

```bash
npm install
npm test          # Vitest + convex-test (4 test suites, 13 tests)
npm run build     # TypeScript strict check + Vite production bundle
npm run preview   # Serve production build at http://127.0.0.1:4173
```

## Deploying Live to Convex Static Hosting

```bash
# 1. Authenticate Convex CLI and link a production project
npx convex login
npx convex deploy

# 2. Configure optional partner keys on the Convex deployment
npx convex env set WORKOS_CLIENT_ID <your-workos-client-id>
npx convex env set WORKOS_ISSUER https://api.workos.com/user_management
npx convex env set FIRECRAWL_API_KEY <your-firecrawl-key>
npx convex env set ASSEMBLYAI_API_KEY <your-assemblyai-key>
npx convex env set SENTRY_DSN <your-sentry-dsn>

# 3. Build frontend with your production VITE_CONVEX_URL and upload static assets
VITE_CONVEX_URL=https://<your-deployment>.convex.cloud npm run build
npx convex run staticHosting:upload
```
