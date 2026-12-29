# FAULTLINE — SRE Outage & Cascading-Failure Simulator

> **Docs claim 99.99% uptime. Break one dependency to watch an outage spread in 14 seconds — then apply protections and re-run to hold uptime.**

[![Live App](https://img.shields.io/badge/Live_App-curious--ptarmigan--278.convex.site-2563EB?style=flat-square)](https://curious-ptarmigan-278.convex.site)
[![Product Launch Video (1080p MP4)](https://img.shields.io/badge/Launch_Video-1080p_MP4-10B981?style=flat-square)](https://github.com/silizabusiness/faultline/releases/download/v0.3.0-demo/faultline-demo.mp4) [![Demo Video](https://img.shields.io/badge/Demo_Video-YouTube-EF4444?style=flat-square)](https://youtu.be/7ZhF3mh1S9c)
[![Tests](https://img.shields.io/badge/Tests-18%2F18_passing-10B981?style=flat-square)](#run-locally)
[![License](https://img.shields.io/badge/License-Apache--2.0-64748B?style=flat-square)](./LICENSE)

Built for **Build Break Week 3** on **Convex** (4 official components) + **Firecrawl**, **Sentry**, **AssemblyAI**, and **WorkOS**.

---

## 30-Second Judge Verification

| Step | Action on [curious-ptarmigan-278.convex.site](https://curious-ptarmigan-278.convex.site) | Expected Live Result |
|---|---|---|
| **1. Outage Cascade** | Click **Simulate 14s Outage** | Redis Session Cache stalls -> Auth, Checkout, API Gateway & Edge CDN cascade to **0.50% availability**, **9950x** error-budget burn, **3.97x** retry storm, **5/8** blast radius. |
| **2. Postmortem & Fix** | Open **Incident Report** (`SEV-1`) -> click **Apply Fix & Re-run Live** | Counterfactual engine shows exact **+99.49 pts** recovery; applying Circuit Breakers holds uptime at **99.99%** and p95 at **52ms**. |
| **3. Edit Topology** | Open **Service Map** -> add/remove a service or dependency, tune timeouts/retries | Live topology updates immediately and syncs to Convex room state. |
| **4. Scenario Library** | Open **Scenarios** -> run *Region Down*, *Bad Deploy*, *DNS Stall*, or *3rd-Party API* | Targets adapt dynamically to any preset, edited, or Firecrawl-imported topology. |
| **5. Run History & Convex** | Open **Run History** | Displays executed drills with `Convex synced` badge, live Convex prod counters, and Sentry trace IDs. |

---

## Product Screenshots (Desktop & Mobile Verified)

| Live Simulation (1440x900) | Auto-Generated Incident Report (1440x900) |
|---|---|
| ![Live Simulation](screenshots/pro/sim-1440x900.png) | ![Incident Report](screenshots/pro/report-1440x900.png) |

| Service Map Editor (1440x900) | SRE Scenario Library (1440x900) |
|---|---|
| ![Service Map](screenshots/pro/map-1440x900.png) | ![Scenario Library](screenshots/pro/scenarios-1440x900.png) |

| Mobile Live Sim (390x844) | Mobile Postmortem (390x844) | Mobile Run History (390x844) |
|---|---|---|
| ![Mobile Sim](screenshots/pro/sim-390x844.png) | ![Mobile Report](screenshots/pro/report-390x844.png) | ![Mobile History](screenshots/pro/history-390x844.png) |

---

## Build Break Partner Stack (Live & Real)

| Partner | What It Does in FAULTLINE | Proof in Repo |
|---|---|---|
| **Convex** | Production backend, 4 official components (`@convex-dev/static-hosting`, `@convex-dev/rate-limiter`, `@convex-dev/aggregate`, `@convex-dev/workpool`), realtime GameDay rooms, persistent drills/certificates, HTTP health & probe endpoints, crons. | `convex/convex.config.ts`, `convex/schema.ts`, `convex/rooms.ts`, `convex/cascade.ts`, `convex/http.ts` |
| **Firecrawl** | Scrapes live public architecture docs into editable service topologies with SSRF validation and Convex `scrapeCache`. | `convex/firecrawl.ts`, `src/shared/urlParser.ts`, `src/components/FirecrawlImportModal.tsx` |
| **Sentry** | Correlates tick-by-tick cascade breadcrumbs and emits structured drill trace receipts surfaced in Inspector, Incident Report, and Run History. | `convex/sentry.ts`, `src/lib/sentry.ts` |
| **AssemblyAI** | Voice & incident command-bar parser (`"sever redis"`, `"harden all"`, `"run drill"`). | `convex/voice.ts`, `src/shared/commandParser.ts` |
| **WorkOS** | Optional AuthKit SSO workspace scoping with zero-login guest judge access. | `src/lib/workos.tsx`, `convex/auth.config.ts` |

---

## SRE Simulation Model & Honest Limitations

- **Deterministic Physics Engine (`src/shared/physics.ts`):** Models synchronous vs. async dependency propagation, exponential retry amplification, Little's Law worker-queue saturation (L = lambda * W), heavy-tail **p95 / p99 latency** divergence, **Google SRE 30-day Error Budget** burn rates, and `CLOSED -> OPEN -> HALF_OPEN` circuit-breaker isolation across 15 one-second ticks (`T+0s..T+14s`).
- **Zero Invented Numbers:** Every KPI, chart point, and Recommended Fix delta in the Incident Report is computed directly by running counterfactual simulations in the engine.
- **Honest Scope Limits:** FAULTLINE is a deterministic architectural cascade simulator. It does not model kernel TCP congestion, JVM/Go stop-the-world GC pauses, stateful DB replication lag, or multi-region BGP convergence. Use it to catch single points of failure and missing circuit breakers before running live production chaos drills.

---

## Run Locally

```bash
npm install
npm test        # 18/18 Vitest tests (physics, SRE postmortem, scenarios, Convex backend)
npm run build   # Strict tsc -b && vite build
npm run dev     # Local Vite dev server
```
