import React, { useState } from "react";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Clock,
  FileText,
  Flame,
  Gauge,
  Play,
  Radio,
  RotateCcw,
  Send,
  ShieldCheck,
  Terminal,
  Zap,
} from "lucide-react";
import { TopologyCanvas3D } from "./TopologyCanvas3D";
import { NodeInspector } from "./NodeInspector";
import { DEFAULT_DEFENSE, DEFAULT_FAULT, DRILL_TOTAL_TICKS } from "../shared/physics";
import type {
  DrillBreadcrumb,
  ErrorBudgetImpact,
  NodeDefenseConfig,
  NodeFaultConfig,
  TickSnapshot,
  TopologyBlueprint,
} from "../shared/types";
import type { CorrelatedTraceReceipt } from "../lib/sentry";
import type { VoiceLogEntry } from "../lib/engineAdapter";

interface LiveSimViewProps {
  blueprint: TopologyBlueprint;
  snapshot: TickSnapshot;
  errorBudget: ErrorBudgetImpact;
  tickHistory: TickSnapshot[];
  currentTick: number;
  isRunning: boolean;
  allHardened: boolean;
  faults: Record<string, NodeFaultConfig>;
  defenses: Record<string, NodeDefenseConfig>;
  selectedNodeId: string;
  breadcrumbs: DrillBreadcrumb[];
  sentryTraces: CorrelatedTraceReceipt[];
  voiceLog: VoiceLogEntry[];
  onSelectNode: (id: string) => void;
  onSetFault: (nodeId: string, cfg: NodeFaultConfig) => void;
  onSetDefense: (nodeId: string, cfg: NodeDefenseConfig) => void;
  onDispatchSentry: () => void;
  onRunDrill: (mode?: "unguarded" | "hardened") => void;
  onHardenAll: (enabled: boolean) => void;
  onProveResilience: () => void;
  onReset: () => void;
  onExecuteCommand: (cmd: string, provider?: "assemblyai" | "command_bar") => void;
  onOpenReport: () => void;
}

export const LiveSimView: React.FC<LiveSimViewProps> = ({
  blueprint,
  snapshot,
  errorBudget,
  tickHistory,
  currentTick,
  isRunning,
  allHardened,
  faults,
  defenses,
  selectedNodeId,
  breadcrumbs,
  sentryTraces,
  voiceLog,
  onSelectNode,
  onSetFault,
  onSetDefense,
  onDispatchSentry,
  onRunDrill,
  onHardenAll,
  onProveResilience,
  onReset,
  onExecuteCommand,
  onOpenReport,
}) => {
  const [cmdInput, setCmdInput] = useState("");
  const selectedNode =
    blueprint.nodes.find((n) => n.id === selectedNodeId) ?? blueprint.nodes[0];

  const avail = snapshot.systemAvailabilityPct;
  const availColor =
    avail < 85 ? "text-red-400" : avail < blueprint.claimedSla - 0.5 ? "text-amber-400" : "text-emerald-400";
  const burnColor =
    errorBudget.status === "exhausted"
      ? "text-red-400"
      : errorBudget.status === "fast_burn"
      ? "text-amber-400"
      : "text-emerald-400";

  const handleCmdSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cmdInput.trim()) return;
    onExecuteCommand(cmdInput.trim(), "command_bar");
    setCmdInput("");
  };

  // Build clean 15s availability SVG polyline
  const sparkPoints = tickHistory
    .map((t, idx) => {
      const x = (idx / Math.max(1, DRILL_TOTAL_TICKS)) * 220;
      const y = 38 - (Math.max(0, Math.min(100, t.systemAvailabilityPct)) / 100) * 34;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <div className="flex flex-col flex-1 min-w-0">
      {/* Top Action & 5-Second Clarity Bar */}
      <div className="border-b border-[#212938] bg-[#11161F] px-4 py-3 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-sm sm:text-base font-semibold text-white tracking-tight">
              {blueprint.name}
            </h1>
            <span className="text-[11px] font-mono-tech px-2 py-0.5 rounded bg-[#18202E] border border-[#283347] text-[#94A3B8]">
              Claimed SLO {blueprint.claimedSla}%
            </span>
            {isRunning && (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-mono-tech px-2 py-0.5 rounded bg-blue-500/15 border border-blue-500/35 text-blue-300">
                <Radio className="w-3 h-3 animate-pulse" />
                T+{currentTick}s / {DRILL_TOTAL_TICKS}s
              </span>
            )}
          </div>
          <p className="text-xs text-[#94A3B8] mt-1">
            Break one dependency to watch an outage spread in 14 seconds — then enable protections and re-run to hold uptime.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <button
            type="button"
            onClick={() => onRunDrill("unguarded")}
            disabled={isRunning}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium bg-[#2563EB] hover:bg-blue-500 disabled:opacity-50 text-white transition-colors cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            Simulate 14s Outage
          </button>
          <button
            type="button"
            onClick={() => onRunDrill("hardened")}
            disabled={isRunning}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Fix &amp; Re-run
          </button>
          <button
            type="button"
            onClick={onProveResilience}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium bg-[#171E2B] hover:bg-[#1F293A] border border-[#2B364A] text-[#E6EDF3] transition-colors cursor-pointer"
          >
            <BarChart3 className="w-3.5 h-3.5 text-blue-400" />
            Compare Before / After
          </button>
          <button
            type="button"
            onClick={onOpenReport}
            className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md text-xs font-medium bg-[#171E2B] hover:bg-[#1F293A] border border-[#2B364A] text-[#94A3B8] hover:text-white transition-colors cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            Report
          </button>
          <button
            type="button"
            onClick={onReset}
            aria-label="Reset simulation"
            className="inline-flex items-center justify-center h-8 w-8 rounded-md bg-[#171E2B] hover:bg-[#1F293A] border border-[#2B364A] text-[#94A3B8] hover:text-white transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Real-Time SRE KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-2.5 p-3 sm:p-4 border-b border-[#212938] bg-[#0D1118]">
        <div className="rounded-lg border border-[#212938] bg-[#11161F] p-3">
          <div className="flex items-center justify-between text-[11px] text-[#7D899C]">
            <span>Availability</span>
            <Activity className="w-3.5 h-3.5" />
          </div>
          <div className={`text-lg sm:text-xl font-semibold font-mono-tech mt-1 ${availColor}`}>
            {avail.toFixed(2)}%
          </div>
          <div className="text-[11px] text-[#7D899C] mt-0.5">
            Target {blueprint.claimedSla}% SLO
          </div>
        </div>

        <div className="rounded-lg border border-[#212938] bg-[#11161F] p-3">
          <div className="flex items-center justify-between text-[11px] text-[#7D899C]">
            <span>Error Budget Burn</span>
            <Flame className="w-3.5 h-3.5" />
          </div>
          <div className={`text-lg sm:text-xl font-semibold font-mono-tech mt-1 ${burnColor}`}>
            {errorBudget.burnRateMultiplier >= 100
              ? `${Math.round(errorBudget.burnRateMultiplier)}x`
              : `${errorBudget.burnRateMultiplier.toFixed(1)}x`}
          </div>
          <div className="text-[11px] text-[#7D899C] mt-0.5">
            30d budget: {errorBudget.monthlyBudgetMinutes}m
          </div>
        </div>

        <div className="rounded-lg border border-[#212938] bg-[#11161F] p-3">
          <div className="flex items-center justify-between text-[11px] text-[#7D899C]">
            <span>Latency p95 / p99</span>
            <Clock className="w-3.5 h-3.5" />
          </div>
          <div className="text-lg sm:text-xl font-semibold font-mono-tech mt-1 text-white">
            {Math.round(snapshot.criticalPathLatencyMs)}
            <span className="text-xs text-[#7D899C] font-normal"> / {Math.round(snapshot.criticalPathP99Ms)}ms</span>
          </div>
          <div className="text-[11px] text-[#7D899C] mt-0.5">
            Critical path tail
          </div>
        </div>

        <div className="rounded-lg border border-[#212938] bg-[#11161F] p-3">
          <div className="flex items-center justify-between text-[11px] text-[#7D899C]">
            <span>Retry Amplification</span>
            <Zap className="w-3.5 h-3.5" />
          </div>
          <div
            className={`text-lg sm:text-xl font-semibold font-mono-tech mt-1 ${
              snapshot.peakRetryAmplification > 1.8 ? "text-amber-400" : "text-white"
            }`}
          >
            {snapshot.peakRetryAmplification.toFixed(2)}x
          </div>
          <div className="text-[11px] text-[#7D899C] mt-0.5">
            {snapshot.peakRetryAmplification > 1.8 ? "Retry storm active" : "Within budget"}
          </div>
        </div>

        <div className="col-span-2 sm:col-span-1 rounded-lg border border-[#212938] bg-[#11161F] p-3">
          <div className="flex items-center justify-between text-[11px] text-[#7D899C]">
            <span>Blast Radius</span>
            <AlertTriangle className="w-3.5 h-3.5" />
          </div>
          <div className="text-lg sm:text-xl font-semibold font-mono-tech mt-1 text-white">
            {snapshot.blastRadiusNodes.length}
            <span className="text-xs text-[#7D899C] font-normal"> / {blueprint.nodes.length}</span>
          </div>
          <div className="text-[11px] text-[#7D899C] mt-0.5">
            {snapshot.trippedBreakers.length > 0
              ? `${snapshot.trippedBreakers.length} breaker(s) OPEN`
              : "Services impacted"}
          </div>
        </div>
      </div>

      {/* Main Workspace: Graph + Node Inspector */}
      <div className="flex-1 flex flex-col xl:flex-row min-h-0">
        <div className="flex-1 min-w-0 bg-[#0B0E14] border-b xl:border-b-0 xl:border-r border-[#212938]">
          <TopologyCanvas3D
            blueprint={blueprint}
            snapshot={snapshot}
            faults={faults}
            defenses={defenses}
            selectedNodeId={selectedNode.id}
            onSelectNode={onSelectNode}
          />
        </div>

        <div className="w-full xl:w-[340px] shrink-0 bg-[#0F131B]">
          <NodeInspector
            node={selectedNode}
            snapshot={snapshot}
            fault={faults[selectedNode.id] ?? DEFAULT_FAULT}
            defense={defenses[selectedNode.id] ?? DEFAULT_DEFENSE}
            breadcrumbs={breadcrumbs}
            sentryTraces={sentryTraces}
            onSetFault={onSetFault}
            onSetDefense={onSetDefense}
            onDispatchSentry={onDispatchSentry}
          />
        </div>
      </div>

      {/* Bottom Timeline Sparkline + Incident Command Bar */}
      <div className="border-t border-[#212938] bg-[#11161F] p-3 sm:px-4 grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
        {/* 14s Timeline & Sparkline */}
        <div className="lg:col-span-5 flex items-center gap-3">
          <div className="shrink-0">
            <div className="text-[10px] uppercase tracking-wider text-[#7D899C] font-semibold">
              14s Availability Curve
            </div>
            <div className="text-xs font-mono-tech text-white mt-0.5">
              T+{currentTick}s · {avail.toFixed(1)}%
            </div>
          </div>
          <svg viewBox="0 0 220 42" className="w-full max-w-[220px] h-10 bg-[#0B0E14] rounded border border-[#212938] p-1">
            <line x1="0" y1="6" x2="220" y2="6" stroke="#252E3E" strokeDasharray="3 3" strokeWidth="1" />
            {tickHistory.length > 1 && (
              <polyline
                fill="none"
                stroke={avail < 85 ? "#EF4444" : avail < 98 ? "#F59E0B" : "#10B981"}
                strokeWidth="2"
                points={sparkPoints}
              />
            )}
          </svg>
        </div>

        {/* Incident Command Bar (AssemblyAI / Text) */}
        <div className="lg:col-span-5">
          <form onSubmit={handleCmdSubmit} className="flex items-center gap-2">
            <div className="relative flex-1">
              <Terminal className="w-3.5 h-3.5 text-[#7D899C] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={cmdInput}
                onChange={(e) => setCmdInput(e.target.value)}
                placeholder='Command: "sever redis", "harden all", "run drill"'
                className="w-full h-8 pl-8 pr-2.5 rounded-md bg-[#0B0E14] border border-[#252E3E] text-xs text-white placeholder-[#64748B] focus:outline-none focus:border-blue-500"
              />
            </div>
            <button
              type="submit"
              aria-label="Execute incident command"
              className="h-8 px-2.5 rounded-md bg-[#171E2B] hover:bg-[#1F293A] border border-[#2B364A] text-xs text-white flex items-center gap-1 cursor-pointer"
            >
              <Send className="w-3 h-3" />
              Run
            </button>
          </form>
          {voiceLog[0] && (
            <div className="text-[11px] text-[#7D899C] mt-1 truncate">
              Last cmd: <span className="text-[#C9D2E0]">{voiceLog[0].summary}</span>
            </div>
          )}
        </div>

        {/* Quick Global Protection Toggle */}
        <div className="lg:col-span-2 flex justify-start lg:justify-end">
          <button
            type="button"
            onClick={() => onHardenAll(!allHardened)}
            className={`h-8 px-3 rounded-md text-xs font-medium border flex items-center gap-1.5 transition-colors cursor-pointer ${
              allHardened
                ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                : "bg-[#171E2B] border-[#2B364A] text-[#C9D2E0] hover:bg-[#1F293A]"
            }`}
          >
            <Gauge className="w-3.5 h-3.5" />
            {allHardened ? "All Protected" : "Protect All"}
          </button>
        </div>
      </div>
    </div>
  );
};
