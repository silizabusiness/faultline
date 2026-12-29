import React, { useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Info,
  Play,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import type { IncidentReportData, NodeDefenseConfig } from "../shared/types";

interface IncidentReportViewProps {
  report: IncidentReportData | null;
  onApplyFixAndRerun: (defensePatch: Record<string, NodeDefenseConfig>, fixLabel: string) => void;
  onRunNewDrill: () => void;
}

export const IncidentReportView: React.FC<IncidentReportViewProps> = ({
  report,
  onApplyFixAndRerun,
  onRunNewDrill,
}) => {
  const [copied, setCopied] = useState(false);

  if (!report) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
        <p className="text-sm text-[#94A3B8]">No simulation report generated yet.</p>
        <button
          type="button"
          onClick={onRunNewDrill}
          className="mt-3 inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-[#2563EB] text-xs font-medium text-white cursor-pointer"
        >
          <Play className="w-3.5 h-3.5" />
          Run 14s Outage Drill
        </button>
      </div>
    );
  }

  const { drill, errorBudget, certificate, recommendedFixes, unguardedTicks, hardenedTicks } = report;
  const peakP95 = Math.max(...drill.ticks.map((t) => t.criticalPathLatencyMs));
  const peakP99 = Math.max(...drill.ticks.map((t) => t.criticalPathP99Ms));

  const sevClasses =
    report.severity === "SEV-1"
      ? "bg-red-500/15 text-red-300 border-red-500/35"
      : report.severity === "SEV-2"
      ? "bg-amber-500/15 text-amber-300 border-amber-500/35"
      : "bg-emerald-500/15 text-emerald-300 border-emerald-500/35";

  // Dual-line Before vs After SVG chart
  const toPolyline = (ticks: typeof unguardedTicks) =>
    ticks
      .map((t, i) => {
        const x = 44 + (i / Math.max(1, ticks.length - 1)) * 812;
        const y = 136 - (Math.max(0, Math.min(100, t.systemAvailabilityPct)) / 100) * 118;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");

  const buildMarkdown = () => {
    const fixLines = recommendedFixes
      .map(
        (f, i) =>
          `${i + 1}. **${f.title}** — Projected availability: ${f.projectedFinalAvailabilityPct}% (+${f.availabilityGainPts} pts), p95: ${Math.round(f.projectedP95Ms)}ms`
      )
      .join("\n");
    return `# Incident Report: ${report.reportId} [${report.severity}]
- **Topology:** ${report.topologyName}
- **Scenario:** ${report.scenarioName}
- **Origin Service:** ${report.originNodeName}
- **Verification Hash:** ${certificate.verificationHash}

## Executive Summary
${report.executiveSummary}

## SLO & Error Budget Impact
- Claimed SLO: ${errorBudget.claimedSlaPct}% (30d budget: ${errorBudget.monthlyBudgetMinutes} min)
- Final Availability: ${drill.finalAvailabilityPct}% (Min: ${drill.minAvailabilityPct}%)
- Burn Rate: ${errorBudget.burnRateMultiplier}x
- Peak Latency: p95 ${Math.round(peakP95)}ms / p99 ${Math.round(peakP99)}ms
- Peak Retry Amplification: ${drill.peakRetryAmplification}x

## Root Cause
${report.rootCause}

## Recommended Fixes (Simulated Counterfactuals)
${fixLines}
`;
  };

  const handleCopyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(buildMarkdown());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors in headless
    }
  };

  const handleDownloadJson = () => {
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${report.reportId.toLowerCase()}-postmortem.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex-1 flex flex-col min-w-0">
      {/* Header */}
      <div className="border-b border-[#212938] bg-[#11161F] px-4 py-3 flex flex-col md:flex-row md:items-center md:justify-between gap-2.5">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className={`text-[11px] font-mono-tech px-2 py-0.5 rounded border font-semibold ${sevClasses}`}>
              {report.severity}
            </span>
            <h1 className="text-sm sm:text-base font-semibold text-white">
              Incident Report · {report.reportId}
            </h1>
            <span className="text-xs text-[#7D899C]">
              {report.topologyName} — {report.scenarioName}
            </span>
          </div>
          <div className="text-[11px] font-mono-tech text-[#7D899C] mt-1 flex items-center gap-3 flex-wrap">
            <span>Receipt: {certificate.verificationHash.slice(0, 16)}</span>
            {report.sentryTraceId && <span>Sentry Trace: {report.sentryTraceId}</span>}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopyMarkdown}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium bg-[#171E2B] hover:bg-[#1F293A] border border-[#2B364A] text-[#E6EDF3] cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? "Copied" : "Copy Postmortem"}
          </button>
          <button
            type="button"
            onClick={handleDownloadJson}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium bg-[#171E2B] hover:bg-[#1F293A] border border-[#2B364A] text-[#E6EDF3] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export JSON
          </button>
        </div>
      </div>

      {/* Report Body */}
      <div className="p-3 sm:p-4 space-y-4 max-w-6xl w-full">
        {/* Executive Summary + Root Cause */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          <section className="rounded-lg border border-[#212938] bg-[#11161F] p-4 space-y-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#94A3B8]">
              Executive Impact Summary
            </h2>
            <p className="text-xs sm:text-sm text-[#E6EDF3] leading-relaxed">
              {report.executiveSummary}
            </p>
          </section>

          <section className="rounded-lg border border-[#212938] bg-[#11161F] p-4 space-y-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#94A3B8]">
              Root Cause Mechanism
            </h2>
            <p className="text-xs sm:text-sm text-[#C9D2E0] leading-relaxed">
              {report.rootCause}
            </p>
          </section>
        </div>

        {/* SLO & Error Budget Metrics Grid */}
        <section className="rounded-lg border border-[#212938] bg-[#11161F] p-4">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#94A3B8] mb-3">
            SLO &amp; Error Budget Telemetry (Computed from Engine)
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="p-2.5 rounded bg-[#0B0E14] border border-[#1E2636]">
              <div className="text-[#7D899C]">Final / Min Availability</div>
              <div className="text-base font-mono-tech font-semibold text-white mt-0.5">
                {drill.finalAvailabilityPct}%{" "}
                <span className="text-xs text-[#7D899C] font-normal">(min {drill.minAvailabilityPct}%)</span>
              </div>
            </div>
            <div className="p-2.5 rounded bg-[#0B0E14] border border-[#1E2636]">
              <div className="text-[#7D899C]">Error Budget Burn Rate</div>
              <div className="text-base font-mono-tech font-semibold text-amber-300 mt-0.5">
                {errorBudget.burnRateMultiplier >= 100
                  ? `${Math.round(errorBudget.burnRateMultiplier)}x`
                  : `${errorBudget.burnRateMultiplier.toFixed(1)}x`}
              </div>
              <div className="text-[11px] text-[#7D899C]">
                30d budget: {errorBudget.monthlyBudgetMinutes}m
              </div>
            </div>
            <div className="p-2.5 rounded bg-[#0B0E14] border border-[#1E2636]">
              <div className="text-[#7D899C]">Peak p95 / p99 Latency</div>
              <div className="text-base font-mono-tech font-semibold text-white mt-0.5">
                {Math.round(peakP95)} / {Math.round(peakP99)}ms
              </div>
              <div className="text-[11px] text-[#7D899C]">
                Retry amp: {drill.peakRetryAmplification}x
              </div>
            </div>
            <div className="p-2.5 rounded bg-[#0B0E14] border border-[#1E2636]">
              <div className="text-[#7D899C]">Downtime Equivalent</div>
              <div className="text-base font-mono-tech font-semibold text-white mt-0.5">
                {errorBudget.downtimePerHourSec}s / hr
              </div>
              <div className="text-[11px] text-[#7D899C]">
                Blast radius: {drill.blastRadiusCount} services
              </div>
            </div>
          </div>
        </section>

        {/* Before vs After Fix Chart */}
        <section className="rounded-lg border border-[#212938] bg-[#11161F] p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#94A3B8]">
                Before vs. After Resilience Comparison (0s – 14s)
              </h2>
              <p className="text-xs text-[#7D899C] mt-0.5">
                Unguarded cascade (<span className="text-red-400 font-mono-tech">{certificate.unguardedFinalSlaPct}%</span>) vs. Hardened stack (<span className="text-emerald-400 font-mono-tech">{certificate.hardenedFinalSlaPct}%</span>) —{" "}
                <strong className="text-emerald-300 font-mono-tech">+{certificate.slaImprovementPts} pts</strong> uptime recovered ({certificate.downtimeSavedPerHourSec}s/hr saved).
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px]">
              <span className="flex items-center gap-1.5 text-red-300">
                <span className="w-2.5 h-0.5 bg-red-500 inline-block" /> Unguarded
              </span>
              <span className="flex items-center gap-1.5 text-emerald-300">
                <span className="w-2.5 h-0.5 bg-emerald-400 inline-block" /> Hardened
              </span>
            </div>
          </div>

          <div className="w-full overflow-x-auto">
            <svg viewBox="0 0 880 162" className="w-full min-w-[320px] h-44 bg-[#0B0E14] rounded border border-[#1E2636]">
              {[0, 25, 50, 75, 100].map((pct) => {
                const y = 136 - (pct / 100) * 118;
                return (
                  <g key={pct}>
                    <line x1="44" y1={y} x2="860" y2={y} stroke="#1E2636" strokeWidth="1" />
                    <text x="8" y={y + 3} fill="#64748B" fontSize="10" fontFamily="JetBrains Mono, monospace">
                      {pct}%
                    </text>
                  </g>
                );
              })}
              <polyline fill="none" stroke="#EF4444" strokeWidth="2.5" points={toPolyline(unguardedTicks)} />
              <polyline fill="none" stroke="#10B981" strokeWidth="2.5" points={toPolyline(hardenedTicks)} />
              <text x="44" y="154" fill="#64748B" fontSize="10" fontFamily="JetBrains Mono, monospace">T+0s</text>
              <text x="442" y="154" fill="#64748B" fontSize="10" fontFamily="JetBrains Mono, monospace">T+7s</text>
              <text x="824" y="154" fill="#64748B" fontSize="10" fontFamily="JetBrains Mono, monospace">T+14s</text>
            </svg>
          </div>
        </section>

        {/* Ranked Recommended Fixes (Real Counterfactual Simulations) */}
        <section className="rounded-lg border border-[#212938] bg-[#11161F] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#94A3B8] flex items-center gap-1.5">
              <Wrench className="w-3.5 h-3.5 text-blue-400" />
              Recommended Fixes (Counterfactual Engine Runs)
            </h2>
            <span className="text-[11px] text-[#7D899C]">Click any fix to apply &amp; re-run live</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {recommendedFixes.map((fix) => (
              <div
                key={fix.id}
                className="rounded-md border border-[#1F293A] bg-[#0D1118] p-3.5 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-xs font-semibold text-white">{fix.title}</h3>
                    <span
                      className={`text-[11px] font-mono-tech px-1.5 py-0.5 rounded shrink-0 ${
                        fix.availabilityGainPts > 0
                          ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/35"
                          : "bg-[#18202E] text-[#94A3B8] border border-[#2A3548]"
                      }`}
                    >
                      {fix.availabilityGainPts >= 0 ? `+${fix.availabilityGainPts} pts` : `${fix.availabilityGainPts} pts`}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#94A3B8] leading-relaxed">{fix.rationale}</p>
                  <div className="flex items-center gap-3 text-[11px] font-mono-tech text-[#C9D2E0] pt-1">
                    <span>Avail: {fix.projectedFinalAvailabilityPct}%</span>
                    <span>p95: {Math.round(fix.projectedP95Ms)}ms</span>
                    <span>Retry: {fix.projectedPeakRetry}x</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onApplyFixAndRerun(fix.defensePatch, fix.title)}
                  className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium bg-[#171E2B] hover:bg-blue-600 border border-[#2B364A] hover:border-blue-500 text-white transition-colors cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Apply Fix &amp; Re-run Live
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* Chronological Cascade Timeline */}
        <section className="rounded-lg border border-[#212938] bg-[#11161F] p-4 space-y-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#94A3B8]">
            Cascade Event Timeline ({drill.breadcrumbs.length} events)
          </h2>
          <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
            {drill.breadcrumbs.map((ev, idx) => (
              <div
                key={`${ev.tick}-${ev.category}-${idx}`}
                className="flex items-start gap-2.5 px-2.5 py-1.5 rounded bg-[#0B0E14] border border-[#1B2230] text-xs"
              >
                <span className="font-mono-tech text-[11px] text-[#7D899C] shrink-0 w-9">
                  T+{ev.tick}s
                </span>
                {ev.level === "error" ? (
                  <AlertTriangle className="w-3.5 h-3.5 text-red-400 shrink-0 mt-0.5" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                )}
                <span className="text-[#D4DCE8]">{ev.message}</span>
              </div>
            ))}
          </div>
        </section>

        {/* Honest Model Limits */}
        <section className="rounded-lg border border-[#212938] bg-[#0F131B] p-4 flex items-start gap-3">
          <Info className="w-4 h-4 text-[#7D899C] shrink-0 mt-0.5" />
          <div className="text-xs text-[#94A3B8] space-y-1 leading-relaxed">
            <div className="font-semibold text-[#C9D2E0]">Honest Model Scope &amp; Limitations</div>
            <p>
              FAULTLINE models synchronous dependency propagation, exponential retry amplification, Little&apos;s Law worker-queue saturation (L = λ·W), and CLOSED/OPEN/HALF_OPEN circuit-breaker isolation deterministically across 1-second ticks. It does not simulate kernel TCP congestion, garbage-collection stop-the-world pauses, stateful database replication lag, or multi-region BGP convergence. Use these results to catch architectural single points of failure before running live production chaos drills.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
};
