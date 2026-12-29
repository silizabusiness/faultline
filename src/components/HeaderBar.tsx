import React, { useState } from "react";
import {
  Check,
  Copy,
  Globe,
  Layers,
  LogIn,
  LogOut,
  Users,
} from "lucide-react";
import type { TopologyBlueprint } from "../shared/types";
import type { ParticipantInfo } from "../lib/engineAdapter";
import { useWorkosSession } from "../lib/workos";

interface HeaderBarProps {
  blueprints: TopologyBlueprint[];
  activeBlueprint: TopologyBlueprint;
  roomCode: string;
  participants: ParticipantInfo[];
  convexConnected: boolean;
  onSelectBlueprint: (id: string) => void;
  onOpenImportModal: () => void;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
  blueprints,
  activeBlueprint,
  roomCode,
  participants,
  convexConnected,
  onSelectBlueprint,
  onOpenImportModal,
}) => {
  const [copied, setCopied] = useState(false);
  const workos = useWorkosSession();

  const copyRoomLink = () => {
    const shareUrl = `${window.location.origin}${window.location.pathname}?room=${roomCode}`;
    void navigator.clipboard?.writeText(shareUrl);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <header className="relative z-20 flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 border-b border-white/[0.08] bg-[#06080D]/90 backdrop-blur-xl">
      {/* Brand Mark */}
      <div className="flex items-center gap-3">
        <img
          src="/faultline-logo.png"
          alt="FAULTLINE 3D Emblem"
          className="w-9 h-9 rounded-lg object-cover border border-white/10 shadow-md shadow-cyan-500/10"
        />
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display font-bold tracking-[0.14em] text-sm text-white">
              FAULTLINE
            </h1>
            <span className="px-1.5 py-0.5 rounded text-[10px] font-mono-tech uppercase tracking-wider bg-cyan-500/15 text-cyan-300 border border-cyan-500/25">
              3D SLA Studio
            </span>
          </div>
          <p className="text-[11px] text-slate-400 hidden sm:block max-w-md truncate">
            {activeBlueprint.headline}
          </p>
        </div>
      </div>

      {/* Blueprint Switcher + Firecrawl URL Import */}
      <div className="flex items-center gap-2 w-full sm:w-auto min-w-0">
        <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/[0.04] border border-white/10 min-w-0 flex-1 sm:flex-initial">
          <Layers className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
          <select
            aria-label="Select production topology blueprint"
            value={activeBlueprint.id}
            onChange={(e) => onSelectBlueprint(e.target.value)}
            className="bg-transparent text-xs font-medium text-slate-100 focus:outline-none cursor-pointer pr-1 min-w-0 w-full sm:w-auto truncate"
          >
            {blueprints.map((bp) => (
              <option key={bp.id} value={bp.id} className="bg-[#0B0F19] text-slate-100">
                {bp.name} ({bp.claimedSla}% SLA)
              </option>
            ))}
            {activeBlueprint.sourceKind === "firecrawl" && (
              <option value={activeBlueprint.id} className="bg-[#0B0F19] text-cyan-300">
                [Imported] {activeBlueprint.name}
              </option>
            )}
          </select>
        </div>

        <button
          type="button"
          onClick={onOpenImportModal}
          className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-medium bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 border border-cyan-400/30 transition cursor-pointer whitespace-nowrap shrink-0"
        >
          <Globe className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden xs:inline sm:inline">Import Live URL</span>
          <span className="sm:hidden">Import URL</span>
        </button>
      </div>

      {/* Multiplayer GameDay Room + WorkOS Org Sign-In */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={copyRoomLink}
          title="Copy multiplayer GameDay room link"
          className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-xs font-mono-tech text-slate-200 transition cursor-pointer"
        >
          <span
            className={`w-2 h-2 rounded-full ${convexConnected ? "bg-emerald-400" : "bg-cyan-400"} animate-pulse`}
          />
          <span>ROOM {roomCode}</span>
          <span className="flex items-center gap-1 text-slate-400">
            <Users className="w-3 h-3" />
            {participants.length}
          </span>
          {copied ? (
            <Check className="w-3.5 h-3.5 text-emerald-400" />
          ) : (
            <Copy className="w-3.5 h-3.5 text-slate-400" />
          )}
        </button>

        {workos.configured ? (
          workos.isAuthenticated ? (
            <button
              type="button"
              onClick={workos.signOut}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-slate-200 transition cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5 text-slate-400" />
              <span className="max-w-[110px] truncate">{workos.userName}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={workos.signIn}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs bg-white/[0.05] hover:bg-white/[0.1] border border-white/15 text-slate-200 transition cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5 text-cyan-400" />
              <span>WorkOS Sign In</span>
            </button>
          )
        ) : (
          <span
            title="Zero-login open playground active. Set VITE_WORKOS_CLIENT_ID to enable WorkOS Org SSO."
            className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-mono-tech bg-white/[0.03] border border-white/10 text-slate-400"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            OPEN PLAYGROUND · WORKOS READY
          </span>
        )}
      </div>
    </header>
  );
};
