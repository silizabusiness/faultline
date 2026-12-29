import React, { useEffect } from "react";
import { Award, CheckCircle2, Download, ShieldAlert, ShieldCheck, X } from "lucide-react";
import type { ResilienceCertificate, TickSnapshot } from "../shared/types";

interface ResilienceCertificateModalProps {
  certificate: ResilienceCertificate | null;
  comparison: {
    unguardedTicks: TickSnapshot[];
    hardenedTicks: TickSnapshot[];
  } | null;
  onClose: () => void;
}

export const ResilienceCertificateModal: React.FC<ResilienceCertificateModalProps> = ({
  certificate,
  comparison,
  onClose,
}) => {
  useEffect(() => {
    if (!certificate) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [certificate, onClose]);

  if (!certificate) return null;

  const toPolyline = (ticks: TickSnapshot[]) =>
    ticks
      .map((t, i) => {
        const x = (i / Math.max(1, ticks.length - 1)) * 420;
        const y = 95 - (Math.max(0, Math.min(100, t.systemAvailabilityPct)) / 100) * 84;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");

  const downloadProofJson = () => {
    const blob = new Blob([JSON.stringify(certificate, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `faultline-proof-${certificate.certId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="studio-glass-strong rounded-2xl w-full max-w-2xl overflow-hidden border border-cyan-400/25">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-gradient-to-r from-cyan-500/10 via-transparent to-emerald-500/10">
          <div className="flex items-center gap-2.5">
            <Award className="w-5 h-5 text-cyan-400" />
            <div>
              <h2 className="font-display text-sm font-bold tracking-wider uppercase text-white">
                SLA Resilience Proof Certificate
              </h2>
              <p className="text-[11px] font-mono-tech text-slate-400">
                {certificate.certId} · {certificate.topologyName} · Origin: {certificate.originNodeName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/10 text-slate-400 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Before vs After Cards */}
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="rounded-xl p-4 bg-rose-500/[0.08] border border-rose-500/30">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-300">
                <ShieldAlert className="w-4 h-4" />
                <span>Unguarded Baseline</span>
              </div>
              <div className="font-mono-tech text-3xl font-bold text-rose-400 mt-2">
                {certificate.unguardedFinalSlaPct.toFixed(1)}%
              </div>
              <div className="text-[11px] text-slate-400 mt-1 font-mono-tech">
                Claimed {certificate.claimedSlaPct}% · Peak Retry {certificate.unguardedPeakRetry}x
                {certificate.unguardedTimeToCollapseSec !== null &&
                  ` · Collapsed at T+${certificate.unguardedTimeToCollapseSec}s`}
              </div>
            </div>

            <div className="rounded-xl p-4 bg-emerald-500/[0.09] border border-emerald-400/35">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                <ShieldCheck className="w-4 h-4" />
                <span>Hardened (Circuit Breakers + Retry Cap)</span>
              </div>
              <div className="font-mono-tech text-3xl font-bold text-emerald-300 mt-2">
                {certificate.hardenedFinalSlaPct.toFixed(2)}%
              </div>
              <div className="text-[11px] text-slate-300 mt-1 font-mono-tech">
                +{certificate.slaImprovementPts.toFixed(1)} pts saved ·{" "}
                {certificate.downtimeSavedPerHourSec}s/hr downtime prevented
              </div>
            </div>
          </div>

          {/* 14-Second Dual Availability Curve */}
          {comparison && (
            <div className="rounded-xl p-4 bg-black/40 border border-white/10">
              <div className="flex items-center justify-between text-[10px] font-mono-tech uppercase text-slate-400 mb-2">
                <span>14-Second Deterministic Availability Curve (T+0s → T+14s)</span>
                <div className="flex items-center gap-3">
                  <span className="text-emerald-300">━ Hardened</span>
                  <span className="text-rose-400">━ Unguarded</span>
                </div>
              </div>
              <svg viewBox="0 0 420 100" className="w-full h-24 overflow-visible">
                <line x1="0" y1="11" x2="420" y2="11" stroke="rgba(255,255,255,0.08)" strokeDasharray="3 3" />
                <line x1="0" y1="53" x2="420" y2="53" stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
                <polyline
                  fill="none"
                  stroke="#F43F5E"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={toPolyline(comparison.unguardedTicks)}
                />
                <polyline
                  fill="none"
                  stroke="#10B981"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={toPolyline(comparison.hardenedTicks)}
                />
              </svg>
            </div>
          )}

          {/* Verification Hash & Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
            <div className="flex items-center gap-2 text-[11px] font-mono-tech text-slate-400">
              <CheckCircle2 className="w-4 h-4 text-cyan-400 shrink-0" />
              <span className="truncate max-w-[300px]">
                RECEIPT HASH: {certificate.verificationHash}
              </span>
            </div>

            <button
              type="button"
              onClick={downloadProofJson}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs transition cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Proof JSON</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
