import React, { useState } from "react";
import {
  Activity,
  AlertTriangle,
  Bug,
  CheckCircle2,
  Flame,
  Gauge,
  RotateCcw,
  Shield,
  ShieldCheck,
  Zap,
} from "lucide-react";
import type {
  DrillBreadcrumb,
  NodeDefenseConfig,
  NodeFaultConfig,
  ServiceNode,
  TickSnapshot,
} from "../shared/types";
import type { CorrelatedTraceReceipt } from "../lib/sentry";
import { isSentryLive } from "../lib/sentry";

interface NodeInspectorProps {
  node: ServiceNode;
  snapshot: TickSnapshot;
  fault: NodeFaultConfig;
  defense: NodeDefenseConfig;
  breadcrumbs: DrillBreadcrumb[];
  sentryTraces: CorrelatedTraceReceipt[];
  onSetFault: (nodeId: string, config: NodeFaultConfig) => void;
  onSetDefense: (nodeId: string, config: NodeDefenseConfig) => void;
  onDispatchSentry: () => void;
}

export const NodeInspector: React.FC<NodeInspectorProps> = ({
  node,
  snapshot,
  fault,
  defense,
  breadcrumbs,
  sentryTraces,
  onSetFault,
  onSetDefense,
  onDispatchSentry,
}) => {
  const [tab, setTab] = useState<"controls" | "sentry">("controls");
  const tel = snapshot.nodes[node.id];

  const statusBadge =
    tel?.status === "critical"
      ? "bg-rose-500/20 text-rose-300 border-rose-500/40"
      : tel?.status === "degraded"
        ? "bg-amber-500/20 text-amber-300 border-amber-500/40"
        : tel?.status === "isolated"
          ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
          : "bg-cyan-500/15 text-cyan-300 border-cyan-500/35";

  return (
    <aside className="relative z-10 w-full lg:w-[340px] shrink-0 h-full studio-glass border-l border-white/[0.08] flex flex-col overflow-hidden">
      {/* Tabs */}
      <div className="flex border-b border-white/[0.08]">
        <button
          type="button"
          onClick={() => setTab("controls")}
          className={`flex-1 py-2.5 text-xs font-medium flex items-center justify-center gap-1.5 transition cursor-pointer ${
            tab === "controls"
              ? "text-cyan-300 border-b-2 border-cyan-400 bg-cyan-500/[0.06]"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          <Zap className="w-3.5 h-3.5" />
          <span>Monolith Control</span>
        </button>
        <button
          type="button"
          onClick={() => setTab("sentry")}
          className={`flex-1 py-2.5 text-xs font-medium flex items-center justify-center gap-1.5 transition cursor-pointer ${
            tab === "sentry"
              ? "text-cyan-300 border-b-2 border-cyan-400 bg-cyan-500/[0.06]"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          <Bug className="w-3.5 h-3.5" />
          <span>Sentry Trace</span>
          {breadcrumbs.length > 0 && (
            <span className="px-1.5 py-0.2 rounded-full bg-rose-500/20 text-rose-300 font-mono-tech text-[10px]">
              {breadcrumbs.length}
            </span>
          )}
        </button>
      </div>

      {tab === "controls" ? (
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Selected Node Header */}
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono-tech text-[10px] uppercase tracking-widest text-slate-400">
                {node.tier} · {node.shortCode}
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-mono-tech uppercase border ${statusBadge}`}
              >
                {tel?.status ?? "healthy"}
              </span>
            </div>
            <h2 className="font-display text-base font-semibold text-white mt-1">
              {node.name}
            </h2>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">{node.description}</p>
          </div>

          {/* Live Telemetry Grid */}
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-2.5">
              <div className="text-[10px] font-mono-tech uppercase text-slate-400">Availability</div>
              <div
                className={`font-mono-tech text-lg font-bold mt-0.5 ${
                  (tel?.availabilityPct ?? 99.99) < 95 ? "text-rose-400" : "text-cyan-300"
                }`}
              >
                {(tel?.availabilityPct ?? node.claimedSla).toFixed(2)}%
              </div>
            </div>
            <div className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-2.5">
              <div className="text-[10px] font-mono-tech uppercase text-slate-400">p95 Latency</div>
              <div
                className={`font-mono-tech text-lg font-bold mt-0.5 ${
                  (tel?.p95LatencyMs ?? 0) > node.timeoutMs * 0.65 ? "text-amber-400" : "text-slate-100"
                }`}
              >
                {Math.round(tel?.p95LatencyMs ?? node.baseLatencyMs)}ms
              </div>
            </div>
            <div className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-2.5">
              <div className="text-[10px] font-mono-tech uppercase text-slate-400">Queue Load</div>
              <div className="font-mono-tech text-sm font-semibold text-slate-100 mt-0.5">
                {Math.round((tel?.queueUtilization ?? 0.45) * 100)}%
              </div>
              <div className="w-full h-1.5 rounded-full bg-white/10 mt-1.5 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    (tel?.queueUtilization ?? 0) > 1.0
                      ? "bg-rose-500"
                      : (tel?.queueUtilization ?? 0) > 0.85
                        ? "bg-amber-400"
                        : "bg-cyan-400"
                  }`}
                  style={{ width: `${Math.min(100, (tel?.queueUtilization ?? 0.45) * 75)}%` }}
                />
              </div>
            </div>
            <div className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-2.5">
              <div className="text-[10px] font-mono-tech uppercase text-slate-400">Retry Amp</div>
              <div
                className={`font-mono-tech text-sm font-semibold mt-0.5 ${
                  (tel?.retryAmplification ?? 1) > 1.4 ? "text-rose-400" : "text-slate-100"
                }`}
              >
                {(tel?.retryAmplification ?? 1).toFixed(2)}x
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5 font-mono-tech">
                {Math.round(tel?.effectiveRps ?? node.baseRps)} RPS
              </div>
            </div>
          </div>

          {/* Fault Injection Controls */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono-tech uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                <Flame className="w-3.5 h-3.5 text-rose-400" />
                Fault Injection
              </span>
              {fault.kind !== "none" && (
                <button
                  type="button"
                  onClick={() =>
                    onSetFault(node.id, { kind: "none", addedLatencyMs: 0, errorRate: 0 })
                  }
                  className="text-[11px] text-cyan-400 hover:text-cyan-300 flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Heal
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() =>
                  onSetFault(node.id, { kind: "sever", addedLatencyMs: 1800, errorRate: 0.98 })
                }
                className={`px-2.5 py-2 rounded-lg text-xs font-medium border flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  fault.kind === "sever"
                    ? "bg-rose-500/25 border-rose-400 text-rose-200"
                    : "bg-white/[0.03] hover:bg-rose-500/15 border-white/10 text-slate-200"
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
                Sever (100%)
              </button>

              <button
                type="button"
                onClick={() =>
                  onSetFault(node.id, { kind: "latency", addedLatencyMs: 1450, errorRate: 0.28 })
                }
                className={`px-2.5 py-2 rounded-lg text-xs font-medium border flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  fault.kind === "latency"
                    ? "bg-amber-500/25 border-amber-400 text-amber-200"
                    : "bg-white/[0.03] hover:bg-amber-500/15 border-white/10 text-slate-200"
                }`}
              >
                <Activity className="w-3.5 h-3.5 text-amber-400" />
                +1450ms Spike
              </button>

              <button
                type="button"
                onClick={() =>
                  onSetFault(node.id, { kind: "saturation", addedLatencyMs: 1100, errorRate: 0.45 })
                }
                className={`px-2.5 py-2 rounded-lg text-xs font-medium border flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  fault.kind === "saturation"
                    ? "bg-orange-500/25 border-orange-400 text-orange-200"
                    : "bg-white/[0.03] hover:bg-orange-500/15 border-white/10 text-slate-200"
                }`}
              >
                <Gauge className="w-3.5 h-3.5 text-orange-400" />
                Saturate CPU
              </button>

              <button
                type="button"
                onClick={() =>
                  onSetFault(node.id, { kind: "none", addedLatencyMs: 0, errorRate: 0 })
                }
                className={`px-2.5 py-2 rounded-lg text-xs font-medium border flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  fault.kind === "none"
                    ? "bg-cyan-500/15 border-cyan-400/40 text-cyan-200"
                    : "bg-white/[0.03] hover:bg-white/[0.08] border-white/10 text-slate-300"
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-cyan-400" />
                Healthy
              </button>
            </div>
          </div>

          {/* Resilience Defenses */}
          <div className="space-y-2 pt-2 border-t border-white/[0.08]">
            <div className="text-[11px] font-mono-tech uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-emerald-400" />
              Resilience Guardrails
            </div>

            {(
              [
                {
                  key: "circuitBreaker" as const,
                  label: "Circuit Breaker (Fast Fallback)",
                  desc: "Opens on downstream spike, isolating cascade.",
                },
                {
                  key: "retryBudgetCap" as const,
                  label: "Retry Budget Cap (≤1.15x)",
                  desc: "Prevents exponential retry-storm amplification.",
                },
                {
                  key: "loadShedding" as const,
                  label: "Adaptive Load Shedding",
                  desc: "Bounds thread-pool saturation above 92%.",
                },
              ] as const
            ).map((item) => {
              const active = defense[item.key];
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() =>
                    onSetDefense(node.id, { ...defense, [item.key]: !active })
                  }
                  className={`w-full text-left p-2.5 rounded-xl border transition flex items-start justify-between gap-2 cursor-pointer ${
                    active
                      ? "bg-emerald-500/15 border-emerald-400/45"
                      : "bg-white/[0.025] hover:bg-white/[0.05] border-white/10"
                  }`}
                >
                  <div>
                    <div className="text-xs font-medium text-slate-100 flex items-center gap-1.5">
                      {active && <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />}
                      {item.label}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">{item.desc}</div>
                  </div>
                  <span
                    className={`px-1.5 py-0.5 rounded font-mono-tech text-[10px] uppercase shrink-0 ${
                      active
                        ? "bg-emerald-400/20 text-emerald-300"
                        : "bg-white/5 text-slate-500"
                    }`}
                  >
                    {active ? "ARMED" : "OFF"}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        /* Sentry Drill Trace Inspector Tab */
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="font-mono-tech text-[10px] uppercase tracking-wider text-slate-400">
              {isSentryLive() ? "Live Sentry DSN Active" : "Structured Trace Mode"}
            </span>
            <button
              type="button"
              onClick={onDispatchSentry}
              className="px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/30 text-cyan-200 text-[11px] font-medium transition cursor-pointer"
            >
              Emit Trace Now
            </button>
          </div>

          {sentryTraces.length > 0 && (
            <div className="space-y-2">
              <div className="text-[10px] font-mono-tech uppercase text-slate-400">
                Correlated Sentry Events
              </div>
              {sentryTraces.slice(0, 3).map((tr) => (
                <div
                  key={tr.eventId}
                  className="p-2.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-1"
                >
                  <div className="flex items-center justify-between font-mono-tech text-[10px]">
                    <span className="text-emerald-300">id: {tr.eventId.slice(0, 12)}</span>
                    <span className="text-slate-500">{tr.mode}</span>
                  </div>
                  <div className="text-[11px] text-slate-200 leading-snug">{tr.message}</div>
                  <div className="flex flex-wrap gap-1 pt-1">
                    <span className="px-1.5 py-0.5 rounded bg-white/5 text-[9px] font-mono-tech text-cyan-300">
                      origin:{tr.tags.origin_node}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-white/5 text-[9px] font-mono-tech text-amber-300">
                      depth:{tr.tags.cascade_depth}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="space-y-1.5">
            <div className="text-[10px] font-mono-tech uppercase text-slate-400">
              Live Cascade Breadcrumbs
            </div>
            {breadcrumbs.length === 0 ? (
              <div className="p-3 rounded-xl bg-white/[0.02] border border-white/5 text-xs text-slate-500">
                Run a 14-second cascade drill or inject a fault to stream real-time Sentry breadcrumbs.
              </div>
            ) : (
              breadcrumbs.slice(0, 16).map((b, idx) => (
                <div
                  key={`${b.tick}-${idx}`}
                  className="p-2 rounded-lg bg-white/[0.025] border border-white/[0.06] text-[11px]"
                >
                  <div className="flex items-center justify-between font-mono-tech text-[10px]">
                    <span
                      className={
                        b.level === "error"
                          ? "text-rose-400"
                          : b.level === "warning"
                            ? "text-amber-300"
                            : "text-emerald-300"
                      }
                    >
                      {b.category}
                    </span>
                    <span className="text-slate-500">T+{b.tick}s</span>
                  </div>
                  <p className="text-slate-300 mt-0.5 leading-snug">{b.message}</p>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </aside>
  );
};
