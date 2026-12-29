import React from "react";
import {
  CheckCircle2,
  Database,
  FileText,
  Globe,
  Mic,
  Play,
  Radio,
  Shield,
} from "lucide-react";
import type { DrillHistoryEntry } from "../shared/types";
import type { GlobalConvexMetrics, VoiceLogEntry } from "../lib/engineAdapter";
import type { CorrelatedTraceReceipt } from "../lib/sentry";

interface HistoryViewProps {
  history: DrillHistoryEntry[];
  convexConnected: boolean;
  roomCode: string;
  globalMetrics: GlobalConvexMetrics;
  sentryTraces: CorrelatedTraceReceipt[];
  voiceLog: VoiceLogEntry[];
  onViewReport: (entry: DrillHistoryEntry) => void;
  onRerunScenario: (scenarioId: string, mode?: "unguarded" | "hardened") => void;
  onOpenImportModal: () => void;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  history,
  convexConnected,
  roomCode,
  globalMetrics,
  sentryTraces,
  voiceLog,
  onViewReport,
  onRerunScenario,
  onOpenImportModal,
}) => {
  return (
    <div className="flex-1 flex flex-col min-w-0">
      <div className="border-b border-[#212938] bg-[#11161F] px-4 py-3">
        <h1 className="text-sm sm:text-base font-semibold text-white">
          Run History &amp; Connected Stack
        </h1>
        <p className="text-xs text-[#94A3B8] mt-0.5">
          Audit past outage drills, compare availability regressions, and inspect live Build Break partner telemetry.
        </p>
      </div>

      <div className="p-3 sm:p-4 space-y-5 max-w-6xl w-full">
        {/* Run History Table / Cards */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#94A3B8]">
              Executed Simulations ({history.length})
            </h2>
            {globalMetrics.liveSynced && (
              <span className="text-[11px] font-mono-tech text-emerald-400">
                Convex Prod Total: {globalMetrics.totalDrills} drills · {globalMetrics.totalCertificates} certs
              </span>
            )}
          </div>

          {history.length === 0 ? (
            <div className="rounded-lg border border-[#212938] bg-[#11161F] p-6 text-center space-y-2">
              <p className="text-xs text-[#94A3B8]">
                No drills recorded in this session yet. Run any scenario to populate history and persist to Convex.
              </p>
              <button
                type="button"
                onClick={() => onRerunScenario("redis-slow", "unguarded")}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-[#2563EB] text-xs font-medium text-white cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                Run First Drill
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              {history.map((run) => {
                const availColor =
                  run.finalAvailabilityPct < 85
                    ? "text-red-400"
                    : run.finalAvailabilityPct < run.claimedSlaPct - 0.5
                    ? "text-amber-400"
                    : "text-emerald-400";
                const timeStr = new Date(run.createdAt).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                  second: "2-digit",
                });

                return (
                  <div
                    key={run.id}
                    className="rounded-lg border border-[#212938] bg-[#11161F] p-3.5 flex flex-col md:flex-row md:items-center md:justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-semibold text-white">
                          {run.scenarioName}
                        </span>
                        <span className="text-[10px] font-mono-tech uppercase px-1.5 py-0.5 rounded bg-[#171E2B] border border-[#263042] text-[#94A3B8]">
                          {run.mode}
                        </span>
                        {run.persistedToConvex && (
                          <span className="text-[10px] font-mono-tech px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-300">
                            Convex synced
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#7D899C] flex items-center gap-2 flex-wrap font-mono-tech">
                        <span>{timeStr}</span>
                        <span>·</span>
                        <span>{run.topologyName}</span>
                        <span>·</span>
                        <span>Origin: {run.originNodeName}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between md:justify-end gap-4 flex-wrap">
                      <div className="flex items-center gap-4 text-xs font-mono-tech">
                        <div>
                          <span className="text-[10px] text-[#64748B] block">Avail</span>
                          <span className={`font-semibold ${availColor}`}>
                            {run.finalAvailabilityPct}%
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] text-[#64748B] block">p95 / p99</span>
                          <span className="text-[#E6EDF3]">
                            {Math.round(run.peakP95Ms)}/{Math.round(run.peakP99Ms)}ms
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] text-[#64748B] block">Retry</span>
                          <span className="text-[#E6EDF3]">{run.peakRetryAmplification}x</span>
                        </div>
                        <div>
                          <span className="text-[10px] text-[#64748B] block">Blast</span>
                          <span className="text-[#E6EDF3]">
                            {run.blastRadiusCount}/{run.totalNodes}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onViewReport(run)}
                          className="inline-flex items-center gap-1 h-7 px-2.5 rounded bg-[#171E2B] hover:bg-[#1F293A] border border-[#2B364A] text-xs text-white cursor-pointer"
                        >
                          <FileText className="w-3 h-3" />
                          Report
                        </button>
                        <button
                          type="button"
                          onClick={() => onRerunScenario(run.scenarioId, run.mode === "hardened" ? "hardened" : "unguarded")}
                          className="inline-flex items-center gap-1 h-7 px-2.5 rounded bg-[#171E2B] hover:bg-[#1F293A] border border-[#2B364A] text-xs text-[#94A3B8] hover:text-white cursor-pointer"
                        >
                          <Play className="w-3 h-3" />
                          Re-run
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Live Build Break Partner Stack Status */}
        <section className="space-y-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#94A3B8]">
            Connected Platform &amp; Partner Telemetry
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="rounded-lg border border-[#212938] bg-[#11161F] p-3.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                  <Database className="w-3.5 h-3.5 text-emerald-400" />
                  Convex
                </span>
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              </div>
              <p className="text-[11px] text-[#94A3B8]">
                {convexConnected
                  ? `Live prod room ${roomCode} · 4 components (static-hosting, rate-limiter, aggregate, workpool).`
                  : "Local deterministic fallback active."}
              </p>
            </div>

            <div className="rounded-lg border border-[#212938] bg-[#11161F] p-3.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5 text-blue-400" />
                  Firecrawl
                </span>
                <button
                  type="button"
                  onClick={onOpenImportModal}
                  className="text-[10px] text-blue-400 hover:underline cursor-pointer"
                >
                  Import
                </button>
              </div>
              <p className="text-[11px] text-[#94A3B8]">
                Scrapes public architecture docs into editable topologies with SSRF guard &amp; Convex cache.
              </p>
            </div>

            <div className="rounded-lg border border-[#212938] bg-[#11161F] p-3.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                  <Radio className="w-3.5 h-3.5 text-amber-400" />
                  Sentry
                </span>
                <span className="text-[10px] font-mono-tech text-[#94A3B8]">
                  {sentryTraces.length} traces
                </span>
              </div>
              <p className="text-[11px] text-[#94A3B8]">
                {sentryTraces[0]
                  ? `Latest trace ${sentryTraces[0].eventId.slice(0, 12)}… correlated to drill breadcrumbs.`
                  : "Correlates cascade breadcrumbs & drill trace receipts automatically."}
              </p>
            </div>

            <div className="rounded-lg border border-[#212938] bg-[#11161F] p-3.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                  <Mic className="w-3.5 h-3.5 text-blue-400" />
                  AssemblyAI
                </span>
                <span className="text-[10px] font-mono-tech text-[#94A3B8]">
                  {voiceLog.length} cmds
                </span>
              </div>
              <p className="text-[11px] text-[#94A3B8]">
                Voice &amp; incident command-bar parser ("sever", "harden all", "run drill").
              </p>
            </div>

            <div className="rounded-lg border border-[#212938] bg-[#11161F] p-3.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5 text-emerald-400" />
                  WorkOS
                </span>
                <span className="text-[10px] font-mono-tech text-[#94A3B8]">AuthKit</span>
              </div>
              <p className="text-[11px] text-[#94A3B8]">
                Optional SSO workspace scoping with zero-login guest judge access.
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
