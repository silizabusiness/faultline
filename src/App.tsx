import React, { useState } from "react";
import { TopologyCanvas3D } from "./components/TopologyCanvas3D";
import { HeaderBar } from "./components/HeaderBar";
import { NodeInspector } from "./components/NodeInspector";
import { ControlDock } from "./components/ControlDock";
import { FirecrawlImportModal } from "./components/FirecrawlImportModal";
import { ResilienceCertificateModal } from "./components/ResilienceCertificateModal";
import { useFaultlineEngine } from "./lib/engineAdapter";
import { DEFAULT_DEFENSE, DEFAULT_FAULT } from "./shared/physics";

export function App() {
  const engine = useFaultlineEngine();
  const [importOpen, setImportOpen] = useState(false);
  const [showHook, setShowHook] = useState(true);

  const selectedNode =
    engine.blueprint.nodes.find((n) => n.id === engine.selectedNodeId) ??
    engine.blueprint.nodes[0];

  return (
    <div className="min-h-screen lg:h-screen w-screen flex flex-col bg-[#06080D] text-slate-100 overflow-x-hidden lg:overflow-hidden">
      <HeaderBar
        blueprints={engine.blueprints}
        activeBlueprint={engine.blueprint}
        roomCode={engine.roomCode}
        participants={engine.participants}
        convexConnected={engine.convexConnected}
        onSelectBlueprint={engine.selectBlueprint}
        onOpenImportModal={() => setImportOpen(true)}
      />

      <main className="flex-1 flex flex-col lg:flex-row min-h-0 lg:overflow-hidden relative">
        <div className="h-[360px] sm:h-[430px] lg:h-auto lg:flex-1 relative shrink-0 lg:shrink">
          {showHook && (
            <div className="hidden sm:flex absolute top-4 left-4 z-10 max-w-md studio-glass rounded-xl px-4 py-3 flex-col gap-2 border border-cyan-400/25 fl-enter">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-mono-tech uppercase tracking-wider bg-rose-500/20 text-rose-300 border border-rose-500/30">
                      99.99% Claimed → Outage in 14s
                    </span>
                    <span className="text-[10px] font-mono-tech text-cyan-300">5-Partner Live Stack</span>
                  </div>
                  <p className="text-xs font-semibold text-white leading-snug">
                    Watch one slow Redis cache trigger a retry storm — then arm circuit breakers &amp; prove SLA recovery.
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Dismiss quick start"
                  onClick={() => setShowHook(false)}
                  className="text-slate-400 hover:text-white text-xs px-1 cursor-pointer"
                >
                  ✕
                </button>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowHook(false);
                    engine.runCascadeDrill();
                  }}
                  className="px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-rose-500 hover:bg-rose-400 text-white shadow shadow-rose-500/30 transition cursor-pointer"
                >
                  ▶ Run 14s Cascade Drill
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowHook(false);
                    engine.proveResilienceComparison();
                  }}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 border border-cyan-400/30 transition cursor-pointer"
                >
                  Prove Before / After
                </button>
              </div>
            </div>
          )}
          <TopologyCanvas3D
            blueprint={engine.blueprint}
            snapshot={engine.currentSnapshot}
            faults={engine.faults}
            defenses={engine.defenses}
            selectedNodeId={selectedNode.id}
            onSelectNode={engine.setSelectedNodeId}
          />
        </div>

        <NodeInspector
          node={selectedNode}
          snapshot={engine.currentSnapshot}
          fault={engine.faults[selectedNode.id] ?? DEFAULT_FAULT}
          defense={engine.defenses[selectedNode.id] ?? DEFAULT_DEFENSE}
          breadcrumbs={engine.breadcrumbs}
          sentryTraces={engine.sentryTraces}
          onSetFault={engine.setNodeFault}
          onSetDefense={engine.setNodeDefense}
          onDispatchSentry={engine.dispatchManualSentryTrace}
        />
      </main>

      <ControlDock
        blueprint={engine.blueprint}
        snapshot={engine.currentSnapshot}
        tickHistory={engine.tickHistory}
        currentTick={engine.currentTick}
        isRunning={engine.isRunning}
        allHardened={engine.allHardened}
        voiceLog={engine.voiceLog}
        onRunDrill={engine.runCascadeDrill}
        onHardenAll={engine.hardenAll}
        onProveResilience={engine.proveResilienceComparison}
        onReset={engine.resetTopology}
        onExecuteCommand={engine.executeIncidentCommand}
      />

      <FirecrawlImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImport={engine.importUrlTopology}
      />

      <ResilienceCertificateModal
        certificate={engine.certificate}
        comparison={engine.proofComparison}
        onClose={() => engine.setCertificate(null)}
      />
    </div>
  );
}

export default App;
