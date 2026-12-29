import React from "react";
import {
  BarChart3,
  Clock,
  CloudOff,
  Cpu,
  Database,
  Globe,
  Play,
  ServerCrash,
} from "lucide-react";
import { resolveScenarioTargetNode } from "../shared/scenarios";
import type { ScenarioDefinition, TopologyBlueprint } from "../shared/types";

interface ScenariosViewProps {
  blueprint: TopologyBlueprint;
  scenarios: ScenarioDefinition[];
  activeScenarioId: string;
  onRunScenario: (scenarioId: string, mode?: "unguarded" | "hardened") => void;
  onCompareScenario: (scenarioId: string) => void;
}

const CATEGORY_ICON: Record<ScenarioDefinition["category"], React.ComponentType<{ className?: string }>> = {
  cache: Database,
  region: CloudOff,
  deploy: Cpu,
  dns: Globe,
  third_party: ServerCrash,
};

export const ScenariosView: React.FC<ScenariosViewProps> = ({
  blueprint,
  scenarios,
  activeScenarioId,
  onRunScenario,
  onCompareScenario,
}) => {
  return (
    <div className="flex-1 flex flex-col min-w-0">
      <div className="border-b border-[#212938] bg-[#11161F] px-4 py-3">
        <h1 className="text-sm sm:text-base font-semibold text-white">
          SRE Failure Scenario Library
        </h1>
        <p className="text-xs text-[#94A3B8] mt-0.5">
          Inject five classic production failure modes against <strong className="text-white">{blueprint.name}</strong> and compare unguarded cascades against hardened defenses.
        </p>
      </div>

      <div className="p-3 sm:p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
        {scenarios.map((scenario) => {
          const Icon = CATEGORY_ICON[scenario.category];
          const target = resolveScenarioTargetNode(blueprint, scenario);
          const isActive = scenario.id === activeScenarioId;

          return (
            <div
              key={scenario.id}
              className={`rounded-lg border p-4 flex flex-col justify-between gap-4 bg-[#11161F] transition-colors ${
                isActive ? "border-blue-500/60" : "border-[#212938]"
              }`}
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-8 h-8 rounded-md bg-[#171E2B] border border-[#263042] flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4 text-blue-400" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-sm font-semibold text-white leading-tight truncate">
                        {scenario.name}
                      </h2>
                      <div className="text-[11px] text-[#7D899C] truncate">
                        {scenario.realWorldRef}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`text-[10px] font-mono-tech px-1.5 py-0.5 rounded border shrink-0 ${
                      scenario.severity === "SEV-1"
                        ? "bg-red-500/15 text-red-300 border-red-500/35"
                        : "bg-amber-500/15 text-amber-300 border-amber-500/35"
                    }`}
                  >
                    {scenario.severity}
                  </span>
                </div>

                <p className="text-xs text-[#B6C2D2] leading-relaxed">
                  {scenario.summary}
                </p>

                <div className="rounded-md bg-[#0B0E14] border border-[#1E2636] p-2.5 grid grid-cols-3 gap-2 text-[11px] font-mono-tech">
                  <div>
                    <span className="text-[#64748B] block text-[10px]">Target</span>
                    <span className="text-white truncate block">{target.shortCode}</span>
                  </div>
                  <div>
                    <span className="text-[#64748B] block text-[10px]">Latency</span>
                    <span className="text-amber-300">+{scenario.addedLatencyMs}ms</span>
                  </div>
                  <div>
                    <span className="text-[#64748B] block text-[10px]">Error Rate</span>
                    <span className="text-red-300">{Math.round(scenario.errorRate * 100)}%</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-[#1D2534]">
                <button
                  type="button"
                  onClick={() => onRunScenario(scenario.id, "unguarded")}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 h-8 px-2.5 rounded-md text-xs font-medium bg-[#2563EB] hover:bg-blue-500 text-white transition-colors cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  Run Live
                </button>
                <button
                  type="button"
                  onClick={() => onCompareScenario(scenario.id)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 h-8 px-2.5 rounded-md text-xs font-medium bg-[#171E2B] hover:bg-[#1F293A] border border-[#2B364A] text-[#E6EDF3] transition-colors cursor-pointer"
                >
                  <BarChart3 className="w-3.5 h-3.5 text-emerald-400" />
                  Before / After
                </button>
              </div>
            </div>
          );
        })}

        {/* Model Note Card */}
        <div className="rounded-lg border border-[#212938] bg-[#0F131B] p-4 flex flex-col justify-between gap-3">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <Clock className="w-4 h-4 text-[#7D899C]" />
              Deterministic 14-Second Engine
            </div>
            <p className="text-xs text-[#94A3B8] leading-relaxed">
              Every scenario runs through the same Little&apos;s Law queueing &amp; retry-amplification engine (L = λ·W). Target services automatically adapt when you edit your topology or import docs via Firecrawl.
            </p>
          </div>
          <div className="text-[11px] font-mono-tech text-[#7D899C] pt-2 border-t border-[#1D2534]">
            Active topology: {blueprint.nodes.length} nodes · {blueprint.edges.length} edges
          </div>
        </div>
      </div>
    </div>
  );
};
