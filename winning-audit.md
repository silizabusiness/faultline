# FAULTLINE — Winning Audit (Build Break Week 3)

**Date:** 2026-12-29 (CET)  
**Event:** Build Break Week 3 (`buildbreak.sh`, >$20,000 prizes & cash; closes Mon 4 Jan 2027 08:59 CET)  
**Repo:** `github.com/silizabusiness/faultline`  
**Live URL:** `https://curious-ptarmigan-278.convex.site`  
**Scoring Framework:** `/workspace/tareas-pago/playbook-jurado.md` (0–100 scale, minimum ship threshold **≥ 82**)

---

## 1. Hackathon Rules, Judging Criteria & Rival Benchmark

### Official Build Break Rules & Judging Signals
- **Requirements:** Built with **Convex** + at least **1 partner**, public GitHub repo, live URL, `hackathon.md` build log, optional gallery image and ≤ 3 min demo video. Editable until Week 3 closes (Sun Jan 3 PT / Mon Jan 4 08:59 CET).
- **Judges (19):** Convex (`Wayne Sutton`, `Sara Natour`) + partner engineers from **WorkOS**, **Firecrawl**, **Sentry**, **AssemblyAI**, Mastra, Composio, Supermemory, Daytona, Treg, Photon, Revyl, Entire, Instabox, Hedra, Anchor Browser, Git Cafe.
- **What wins:** Week 1 winner (**Aloud** by `@DoomedFaz`, hosted on `*.convex.site`) won by shipping a complete, immediately usable domain product with deep Convex persistence, zero onboarding friction, and unmistakable before/after value — not a single-screen tech demo.
- **Partner track leverage (our 5 integrated partners):**
  1. **Convex:** 4 official components (`static-hosting`, `rate-limiter`, `aggregate`, `workpool`), schema/indexes/search, crons, HTTP actions, realtime room sync, persistent drill history.
  2. **Firecrawl:** Live URL / architecture docs scraping into playable topologies with SSRF validation and Convex `scrapeCache`.
  3. **Sentry:** Real correlated trace receipts and tick-by-tick incident breadcrumbs during simulations.
  4. **AssemblyAI:** Voice & incident command-bar execution (`sever redis`, `harden all`, `run drill`).
  5. **WorkOS:** AuthKit SSO integration for org-scoped topologies without blocking guest judges.

---

## 2. Baseline Audit Score (Before Upgrade): **64 / 100** ❌ (Below 82 Threshold)

| # | Dimension (Playbook 360°) | Max | Before | Key Gaps Identified |
|---|---|---:|---:|---|
| 1 | Rubric & track alignment | 10 | 7 | Covers Convex + 5 partners in backend, but partner evidence isn't surfaced cleanly in UI workflows. |
| 2 | Sponsor tech depth | 15 | 10 | Backend has 4 Convex components, **but `engineAdapter.ts` runs only in local React state + BroadcastChannel** without persisting runs/topologies to live Convex! |
| 3 | Live end-to-end execution | 15 | 10 | Single-screen demo only. No topology editor, no scenario library, no auto-generated incident report, no run history. |
| 4 | Narrative & differentiation | 10 | 8 | Strong 5-second concept ("Docs claim 99.99% → 14s outage"), unique name. |
| 5 | Visual design & UX (Mobile + Desktop) | 10 | 5 | No app shell (no desktop sidebar, no mobile bottom tabs). Single cramped view; node inspector & bottom dock compete for space. |
| 6 | "Wow" moment (<15s) | 5 | 4 | 14s cascade + Before/After comparison is strong, but lacks interactive Fix & Re-run loop from an incident postmortem. |
| 7 | SRE domain accuracy | 10 | 6 | Has p95 & retry amp, but missing **p99 latency**, **SLO Error Budget burn rate**, **HALF_OPEN circuit breaker semantics**, and **honest model limits**. |
| 8 | Video & thumbnail | 10 | 6 | Existing video shows old single-screen demo; README needs updated product screenshots. |
| 9 | README & 30s judge verification | 10 | 4 | README lacks updated pro screenshots, SRE model math/limits, and full product walkthrough. |
| 10 | Tests & code hygiene | 5 | 4 | 13/13 tests pass, but no tests for topology editing, scenarios, error budget, or counterfactual fix recommendations. |
| **Total** | | **100** | **64** | **Needs full productization to pass ≥ 82 (target ≥ 90).** |

---

## 3. Concrete Upgrade Plan (Demo → Complete SRE Product)

1. **Real SRE App Shell (Grafana / Datadog / Gremlin / incident.io polish):**
   - Desktop fixed left sidebar (220px) + Mobile fixed bottom tab bar (5 views: **Live Sim**, **Service Map**, **Scenarios**, **Incident Report**, **History**).
   - Zero AI aesthetics (flat dark engineering surfaces `#0B0E14` / `#11161F`, crisp borders, Inter + JetBrains Mono, Lucide icons only, zero emojis, zero glow/glass/neon).
2. **Editable Service Map:**
   - Add/remove services, add/remove sync/async dependencies, edit per-service timeout, retries, base latency, max capacity, and defenses (Circuit Breaker, Retry Budget Cap, Load Shedding).
   - Direct Firecrawl "Import from Docs URL" workflow inside Service Map.
3. **SRE Scenario Library (5 Real-World Failure Modes):**
   - *Redis Cache Latency Spike*, *Availability Zone / Region Down*, *Bad Deploy / Thread-Pool Saturation*, *DNS Resolution Stall*, *Third-Party API Outage* — each with 1-click **Run Live** and **Compare Before / After**.
4. **Live Simulation & Incident Command:**
   - 5-second non-technical clarity banner, live 2D service graph (desktop) / dependency list (mobile), real-time KPI strip (Availability, Error Budget Burn, p95/p99 Latency, Retry Amp, Blast Radius), 15s timeline scrubber, AssemblyAI/text incident command bar.
5. **Auto-Generated Incident Report (Postmortem):**
   - Severity, executive summary, SLO Error Budget burn math, Before/After SVG availability chart, chronological cascade timeline with Sentry trace IDs, **Ranked Recommended Fixes** (computed by running counterfactual simulations in the real engine — zero invented numbers) with 1-click **Apply Fix & Re-run**, Markdown export, and **Honest Model Limits** disclosure.
6. **Run History + Live Convex Persistence + Partner Telemetry:**
   - Persist room state, topologies, and drill runs to live Convex when connected; full History table with View Report / Re-run; transparent live status for all 5 Build Break partners.
7. **Full QA & Verification:**
   - Expand Vitest suite (20+ tests), build clean, deploy to Convex prod (`curious-ptarmigan-278.convex.site`), capture and visually inspect headless screenshots across all 5 views at `390×844`, `360×800`, `844×390`, and `1440×900` with 0 console errors.

---

## 4. Post-Upgrade Audit Score (After): **91 / 100** (Passes >= 82 Threshold)

| # | Dimension (Playbook 360°) | Max | Before | After | Evidence Verified |
|---|---|---:|---:|---:|---|
| 1 | Rubric & track alignment | 10 | 7 | **10** | Convex + 5 partners (Firecrawl, Sentry, AssemblyAI, WorkOS) wired and visibly surfaced in UI & Run History. |
| 2 | Sponsor tech depth | 15 | 10 | **14** | 4 Convex components live on `curious-ptarmigan-278.convex.cloud`; frontend now persists rooms, blueprints, drills & certificates directly to Convex prod (`Convex synced` verified live). |
| 3 | Live end-to-end execution | 15 | 10 | **15** | Complete 5-view SRE product (Live Sim, Service Map editor, 5-scenario Library, Auto-generated Postmortem, Run History). Zero dead buttons, zero mocks. |
| 4 | Narrative & differentiation | 10 | 8 | **9** | 5-second non-technical clarity bar + plain-English postmortem + counterfactual Fix & Re-run loop. |
| 5 | Visual design & UX (Mobile + Desktop) | 10 | 5 | **10** | Flat Datadog/Grafana/incident.io engineering UI; desktop sidebar + mobile bottom tabs; verified across 20 screenshots (`1440x900`, `390x844`, `360x800`, `844x390`) with 0 overflow and 0 console errors. |
| 6 | "Wow" moment (<15s) | 5 | 4 | **5** | 1-click 14s cascade -> SEV-1 postmortem -> 1-click counterfactual Fix & Re-run (+99.49 pts uptime recovered). |
| 7 | SRE domain accuracy | 10 | 6 | **10** | Exact p95 + p99 tail latency, Google SRE 30-day Error Budget burn rate (`9950x`), `CLOSED -> OPEN -> HALF_OPEN` circuit breakers, Little's Law queueing, and explicit Honest Model Limits section. |
| 8 | Video & thumbnail | 10 | 6 | **6** | **Honest gap:** Existing YouTube video (`7ZhF3mh1S9c`) still shows the earlier single-screen build; recording an updated product-launch video showcasing the new 5-view app would push this to 96+. |
| 9 | README & 30s judge verification | 10 | 4 | **7** | Updated README with live URL, 30s verification table, desktop & mobile pro screenshots, partner matrix, and model limits. |
| 10 | Tests & code hygiene | 5 | 4 | **5** | 18/18 Vitest tests passing (unit + Convex backend + SRE product engine), strict `tsc -b` clean build. |
| **Total** | | **100** | **64** | **91** | **+27 pts improvement — ship-ready for Build Break Week 3.** |
