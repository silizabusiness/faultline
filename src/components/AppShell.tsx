import React from "react";
import {
  Activity,
  Database,
  FileText,
  Flame,
  Globe,
  History,
  Network,
  Shield,
  Users,
} from "lucide-react";
import type { AppView, IncidentReportData, TopologyBlueprint } from "../shared/types";
import type { GlobalConvexMetrics, ParticipantInfo } from "../lib/engineAdapter";
import { useWorkosSession } from "../lib/workos";

interface AppShellProps {
  activeView: AppView;
  onChangeView: (view: AppView) => void;
  blueprints: TopologyBlueprint[];
  activeBlueprint: TopologyBlueprint;
  roomCode: string;
  participants: ParticipantInfo[];
  convexConnected: boolean;
  globalMetrics: GlobalConvexMetrics;
  latestReport: IncidentReportData | null;
  historyCount: number;
  onSelectBlueprint: (id: string) => void;
  onOpenImportModal: () => void;
  children: React.ReactNode;
}

const NAV_ITEMS: { id: AppView; label: string; shortLabel: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "sim", label: "Live Simulation", shortLabel: "Sim", icon: Activity },
  { id: "map", label: "Service Map", shortLabel: "Map", icon: Network },
  { id: "scenarios", label: "Scenarios", shortLabel: "Scenarios", icon: Flame },
  { id: "report", label: "Incident Report", shortLabel: "Report", icon: FileText },
  { id: "history", label: "Run History", shortLabel: "History", icon: History },
];

function FaultlineLogo() {
  return (
    <svg width="24" height="24" viewBox="0 0 28 28" fill="none" aria-hidden="true" className="shrink-0">
      <rect width="28" height="28" rx="6" fill="#171E2B" stroke="#2D3748" strokeWidth="1.2" />
      <path
        d="M4.5 14.5H9.5L12 8.5L15.5 19.5L18.5 13L23.5 13"
        stroke="#3B82F6"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="15.5" cy="19.5" r="2" fill="#EF4444" />
    </svg>
  );
}

export const AppShell: React.FC<AppShellProps> = ({
  activeView,
  onChangeView,
  blueprints,
  activeBlueprint,
  roomCode,
  participants,
  convexConnected,
  globalMetrics,
  latestReport,
  historyCount,
  onSelectBlueprint,
  onOpenImportModal,
  children,
}) => {
  const workos = useWorkosSession();
  const isCustomBlueprint = !blueprints.some((b) => b.id === activeBlueprint.id);

  const getBadge = (id: AppView) => {
    if (id === "map") {
      return (
        <span className="text-[10px] font-mono-tech px-1.5 py-0.5 rounded bg-[#171E2B] text-[#94A3B8] border border-[#252E3E]">
          {activeBlueprint.nodes.length}
        </span>
      );
    }
    if (id === "scenarios") {
      return (
        <span className="text-[10px] font-mono-tech px-1.5 py-0.5 rounded bg-[#171E2B] text-[#94A3B8] border border-[#252E3E]">
          5
        </span>
      );
    }
    if (id === "report" && latestReport) {
      const sevStyle =
        latestReport.severity === "SEV-1"
          ? "bg-red-500/15 text-red-300 border-red-500/35"
          : latestReport.severity === "SEV-2"
          ? "bg-amber-500/15 text-amber-300 border-amber-500/35"
          : "bg-emerald-500/15 text-emerald-300 border-emerald-500/35";
      return (
        <span className={`text-[10px] font-mono-tech px-1.5 py-0.5 rounded border ${sevStyle}`}>
          {latestReport.severity}
        </span>
      );
    }
    if (id === "history") {
      return (
        <span className="text-[10px] font-mono-tech px-1.5 py-0.5 rounded bg-[#171E2B] text-[#94A3B8] border border-[#252E3E]">
          {historyCount}
        </span>
      );
    }
    return null;
  };

  return (
    <div className="min-h-screen w-full flex flex-col lg:flex-row bg-[#0B0E14] text-[#E6EDF3] overflow-x-hidden">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-[236px] lg:shrink-0 lg:h-screen lg:sticky lg:top-0 border-r border-[#212938] bg-[#0F131B]">
        <div className="h-14 px-4 flex items-center gap-2.5 border-b border-[#212938]">
          <FaultlineLogo />
          <div className="min-w-0">
            <div className="text-sm font-semibold tracking-tight text-white leading-none">
              FAULTLINE
            </div>
            <div className="text-[11px] text-[#7D899C] mt-0.5 truncate">
              SRE Outage Simulator
            </div>
          </div>
        </div>

        {/* Active Topology Switcher */}
        <div className="p-3 border-b border-[#212938] space-y-2">
          <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#7D899C]">
            Active Topology
          </label>
          <select
            aria-label="Select topology"
            value={isCustomBlueprint ? "__custom__" : activeBlueprint.id}
            onChange={(e) => {
              if (e.target.value !== "__custom__") onSelectBlueprint(e.target.value);
            }}
            className="w-full h-8 px-2.5 rounded-md bg-[#161C27] border border-[#263042] text-xs text-white focus:outline-none focus:border-blue-500"
          >
            {blueprints.map((bp) => (
              <option key={bp.id} value={bp.id}>
                {bp.name}
              </option>
            ))}
            {isCustomBlueprint && (
              <option value="__custom__">{activeBlueprint.name} (Imported)</option>
            )}
          </select>
          <button
            type="button"
            onClick={onOpenImportModal}
            className="w-full h-8 px-2.5 rounded-md bg-[#161C27] hover:bg-[#1D2534] border border-[#263042] text-xs text-[#C9D2E0] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5 text-blue-400" />
            Import Docs (Firecrawl)
          </button>
        </div>

        {/* Primary Navigation */}
        <nav aria-label="Main navigation" className="flex-1 p-2.5 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeView(item.id)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? "bg-[#1B2436] text-white border border-[#2E3C56]"
                    : "text-[#94A3B8] hover:text-white hover:bg-[#151B26] border border-transparent"
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className={`w-4 h-4 shrink-0 ${active ? "text-blue-400" : "text-[#7D899C]"}`} />
                  <span className="truncate">{item.label}</span>
                </span>
                {getBadge(item.id)}
              </button>
            );
          })}
        </nav>

        {/* Sidebar Footer: Live Convex & Room Status */}
        <div className="p-3 border-t border-[#212938] space-y-2 text-[11px]">
          <div className="flex items-center justify-between text-[#94A3B8]">
            <span className="flex items-center gap-1.5">
              <Database className="w-3.5 h-3.5 text-emerald-400" />
              <span>{convexConnected ? "Convex Live" : "Local Engine"}</span>
            </span>
            <span className="font-mono-tech text-[10px] text-[#E6EDF3]">
              {globalMetrics.liveSynced ? `${globalMetrics.totalDrills} runs` : "ready"}
            </span>
          </div>
          <div className="flex items-center justify-between text-[#94A3B8]">
            <span className="flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-[#7D899C]" />
              <span>Room {roomCode}</span>
            </span>
            <span className="font-mono-tech text-[10px] text-[#94A3B8]">
              {participants.length} online
            </span>
          </div>
          <div className="pt-1 flex items-center justify-between border-t border-[#1C2330]">
            <span className="flex items-center gap-1 text-[10px] text-[#7D899C]">
              <Shield className="w-3 h-3 text-blue-400" />
              SLO {activeBlueprint.claimedSla}%
            </span>
            {workos.configured ? (
              workos.isAuthenticated ? (
                <button type="button" onClick={workos.signOut} className="text-[10px] text-blue-400 hover:underline cursor-pointer">
                  {workos.userName ?? "Sign out"}
                </button>
              ) : (
                <button type="button" onClick={workos.signIn} className="text-[10px] text-blue-400 hover:underline cursor-pointer">
                  WorkOS SSO
                </button>
              )
            ) : (
              <span className="text-[10px] text-[#64748B]">Guest IC</span>
            )}
          </div>
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="lg:hidden sticky top-0 z-30 h-12 px-3 flex items-center justify-between gap-2 border-b border-[#212938] bg-[#0F131B]">
        <div className="flex items-center gap-2 min-w-0">
          <FaultlineLogo />
          <span className="text-sm font-semibold tracking-tight text-white">FAULTLINE</span>
        </div>

        <div className="flex items-center gap-1.5 min-w-0">
          <select
            aria-label="Select topology mobile"
            value={isCustomBlueprint ? "__custom__" : activeBlueprint.id}
            onChange={(e) => {
              if (e.target.value !== "__custom__") onSelectBlueprint(e.target.value);
            }}
            className="max-w-[155px] h-8 px-2 rounded-md bg-[#161C27] border border-[#263042] text-xs text-white truncate"
          >
            {blueprints.map((bp) => (
              <option key={bp.id} value={bp.id}>
                {bp.name}
              </option>
            ))}
            {isCustomBlueprint && (
              <option value="__custom__">{activeBlueprint.name}</option>
            )}
          </select>
          <button
            type="button"
            onClick={onOpenImportModal}
            aria-label="Import docs with Firecrawl"
            className="h-8 w-8 rounded-md bg-[#161C27] border border-[#263042] text-blue-400 flex items-center justify-center shrink-0"
          >
            <Globe className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col pb-16 lg:pb-0">
        {children}
      </div>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 h-14 border-t border-[#212938] bg-[#0F131B] grid grid-cols-5"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onChangeView(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                active ? "text-blue-400" : "text-[#7D899C]"
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="truncate max-w-full px-1">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
