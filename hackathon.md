# Hackathon log

- **Project:** FAULTLINE
- **Event:** Build Break Week 3 + Grand Prize
- **What it does:** Interactive 3D cascading-failure and SLA resilience simulator that turns live architecture docs or production blueprints into playable 3D service topologies with realtime multiplayer GameDay rooms, retry-storm physics, circuit-breaker proofs, Sentry trace correlation, and voice incident commands.
- **Live app:** https://curious-ptarmigan-278.convex.site
- **Repo:** https://github.com/silizabusiness/faultline
- **Frontend:** Convex static hosting
- **Convex deployment:** https://curious-ptarmigan-278.convex.cloud (production, static hosting on https://curious-ptarmigan-278.convex.site)
- **Components:** @convex-dev/static-hosting, @convex-dev/rate-limiter, @convex-dev/aggregate, @convex-dev/workpool
- **Convex features:** schema, indexes, full-text search, queries, mutations, internal mutations, Node actions, scheduler, HTTP actions, crons
- **Auth:** WorkOS
- **AI models:** AssemblyAI speech-to-text (default transcription model)
- **Started:** 2026-12-28T21:58:20Z
- **Last updated:** 2026-12-29T12:35:00Z

## Log

### 2026-12-28T21:58:20Z — Initial architecture, 4 Convex components, 3D Three.js studio, and verified test suite

- Built the shared deterministic cascading-failure physics engine (`src/shared/physics.ts`, `src/shared/blueprints.ts`, `src/shared/types.ts`) modeling Little's Law queue buildup, retry-storm amplification (`1 + retries * failureRate`), synchronous vs. asynchronous propagation, circuit-breaker isolation (`CLOSED` -> `OPEN`), load shedding, and paired Unguarded vs. Hardened 14-second SLA Resilience Proof Certificates across 4 production blueprints.
- Built SSRF-safe URL validation and deterministic Markdown/OpenAPI topology extraction (`src/shared/urlParser.ts`) and the incident command parser (`src/shared/commandParser.ts`).
- Implemented the Convex backend (`convex/convex.config.ts`, `convex/schema.ts`, `convex/components.ts`, `convex/rooms.ts`, `convex/cascade.ts`, `convex/http.ts`, `convex/crons.ts`, `convex/maintenance.ts`, `convex/auth.config.ts`) registering all 4 official components: `@convex-dev/static-hosting`, `@convex-dev/rate-limiter`, `@convex-dev/aggregate`, and `@convex-dev/workpool`.
- Added authentic partner integrations in Convex Node actions and React client:
  - **Firecrawl** (`convex/firecrawl.ts` using `@mendable/firecrawl-js` with 24h `scrapeCache` and SSRF protection).
  - **Sentry** (`src/lib/sentry.ts` using `@sentry/react` + `convex/sentry.ts` structured envelope emitter tagged with `faultline.drill_id`, `origin_node`, and `cascade_depth`).
  - **AssemblyAI** (`convex/voice.ts` using `assemblyai` SDK + `src/components/ControlDock.tsx` Voice Incident Commander).
  - **WorkOS** (`convex/auth.config.ts` + `src/lib/workos.tsx` using `@workos-inc/authkit-react` for optional org persistence while keeping the 1-click playground open without login).
- Built the 3D Three.js interactive studio frontend (`src/components/TopologyCanvas3D.tsx`, `src/components/HeaderBar.tsx`, `src/components/NodeInspector.tsx`, `src/components/ControlDock.tsx`, `src/components/FirecrawlImportModal.tsx`, `src/components/ResilienceCertificateModal.tsx`) with a studio 3D emblem (`public/faultline-logo.png`).
- Verified locally:
  - `CONVEX_AGENT_MODE=anonymous npx convex dev --once` installed all 4 Convex components and compiled all functions cleanly.
  - `npm test` (Vitest + `convex-test`): 4/4 test files passed, 13/13 tests passed.
  - `npm run build` (`tsc -b && vite build`): succeeded with 0 TypeScript or bundle errors.
  - Headless Chrome verification against `vite preview`: HTTP 200, 0 JS console errors, 3D WebGL canvas and HUD verified visually.

### 2026-12-28T22:04:00Z — Production Convex deploy, public repo, and demo video

- Deployed the Convex backend, schema, HTTP actions, and all 4 components (`static-hosting`, `rate-limiter`, `aggregate`, `workpool`) to production `curious-ptarmigan-278`.
- Built the frontend with `VITE_CONVEX_URL=https://curious-ptarmigan-278.convex.cloud` and uploaded `dist/` to Convex Static Hosting.
- Verified live: `https://curious-ptarmigan-278.convex.site/` HTTP 200, `/api/health` JSON `status: ok`, headless Chrome render with 0 console errors and the GameDay room indicator connected (emerald).
- Public repository: https://github.com/silizabusiness/faultline
- Demo video recorded against the live site https://curious-ptarmigan-278.convex.site: `demo/faultline-demo.mp4` (1920x1080, 30 fps, 2:33.6, English voiceover at about -14 LUFS, ambient bed at about -28 LUFS). Closing card shows the live URL and https://github.com/silizabusiness/faultline.

### 2026-12-29T08:40:00Z — 3-second judge hook, mobile UX fixes, modal accessibility, social card & redeploy

- Added a dismissible 3-second quick-start HUD overlay on the live 3D studio (`src/App.tsx`) with 1-click **Run 14s Cascade Drill** and **Prove Before / After** actions plus crisp `prefers-reduced-motion`-safe entrance animations (`src/index.css`).
- Fixed mobile viewport layout (`390×844`): enabled vertical scrolling below `lg` so `NodeInspector` and `ControlDock` never overlap, prevented `Import Live URL` wrapping/clipping in `HeaderBar.tsx`, and adjusted mobile 3D camera distance in `TopologyCanvas3D.tsx`.
- Added `Escape` key and backdrop click dismissal to both `FirecrawlImportModal.tsx` and `ResilienceCertificateModal.tsx`.
- Generated 1280×720 social card (`public/og-image.png`) wired as `og:image` / `twitter:image` in `index.html` and featured at the top of `README.md`, plus a dedicated YouTube thumbnail (`youtube-thumbnail.png`).
- Re-verified `npm test` (4/4 files, 13/13 tests passing), `npm run build`, Convex static hosting redeploy, and live headless Chrome verification (HTTP 200, 0 console errors on desktop and mobile).

### 2026-12-29T09:20:00Z — De-AI product redesign & 5-second clarity pass

- Replaced translucent glass/neon styling (`backdrop-blur`, glowing shadows, cyan-on-dark studio chrome) with flat Datadog/Grafana-style observability surfaces (`#090B0E` canvas, `#11141A` panels, `1px solid #232833` borders, single `#1B55F5` blue accent, semantic red/green status only).
- Added a dedicated plain-English 4-step story bar under the header (*1. Docs claim 99.99% uptime → 2. Break one dependency → 3. Outage spreads in 14s → 4. Turn on protections to hold uptime*) and renamed technical/sci-fi labels (`Monolith Control` → `Service Controls`, `Sever (100%)` → `Take Offline`, `Arm Circuit Breakers` → `Turn On Protections`).
- Re-rendered `public/og-image.png` and `youtube-thumbnail.png` to match the clean product aesthetic, updated `README.md`, redeployed Convex production + static hosting, and verified at `1440×900`, `390×844`, and `360×800` with 0 console errors.

### 2026-12-29T09:28:00Z — Grafana-style 2D node graph, mobile vertical dependency list & live outage caption

- Replaced the WebGL hexagon 3D view with a crisp, zero-overlap Grafana-style 2D SVG service dependency graph on desktop (`>= 768px`) and a full-width vertical dependency list on mobile (`< 768px`) with green/amber/red status dots, latency, uptime, and downstream calls (`src/components/TopologyCanvas3D.tsx`).
- Added a live plain-English outage caption banner above the map (e.g. *Redis Session Cache slow → Global Edge CDN failing → API Gateway failing → 99.5% of traffic lost*) and converted the 4-step guide into a clean numbered `<ol>` list (`src/App.tsx`).
- Regenerated `public/og-image.png` and `youtube-thumbnail.png` using the new 2D node graph, redeployed Convex production + static hosting, and verified live at `1440×900`, `390×844` (idle + mid-outage), and `360×800` with 0 console errors and 13/13 tests passing.

### 2026-12-29T12:35:00Z — Full SRE product upgrade, live Convex persistence, 5 views, 18/18 tests & 20-screenshot QA

- Upgraded FAULTLINE from a single-screen demo into a complete 5-view SRE product: **Live Simulation**, **Service Map & Topology Editor** (add/remove services & sync/async edges, tune timeouts/retries/capacity), **SRE Scenario Library** (5 classic failure modes), **Auto-Generated Incident Report** (SLO Error Budget burn, p95/p99 latency, Before/After chart, counterfactual Recommended Fixes with 1-click Apply & Re-run, Honest Model Limits), and **Run History & Partner Telemetry**.
- Wired frontend `src/lib/engineAdapter.ts` directly to live Convex prod mutations (`api.rooms.createOrJoinRoom`, `api.rooms.setRoomBlueprint`, `api.cascade.startDrill`, `api.cascade.generateProofCertificate`) and `api.cascade.getGlobalMetrics`.
- Expanded Vitest suite to **18/18 passing** (`tests/sre-product.test.ts`).
- Deployed backend & static hosting to live Convex prod (`https://curious-ptarmigan-278.convex.site`) and verified 20 headless Chrome screenshots across `1440x900`, `390x844`, `360x800`, and `844x390` with 0 console errors and 0 horizontal overflow.
