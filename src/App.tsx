import React, { useState } from "react";
import { BarChart3, Play } from "lucide-react";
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

  const selectedNode =
    engine.blueprint.nodes.find((n) => n.id === engine.selectedNodeId) ??
    engine.blueprint.nodes[0];

  return (
    <div className="min-h-screen lg:h-screen w-screen flex flex-col bg-[#090B0E] text-[#E6E8EC] overflow-x-hidden lg:overflow-hidden">
      <HeaderBar
        blueprints={engine.blueprints}
        activeBlueprint={engine.blueprint}
        roomCode={engine.roomCode}
        participants={engine.participants}
        convexConnected={engine.convexConnected}
        onSelectBlueprint={engine.selectBlueprint}
        onOpenImportModal={() => setImportOpen(true)}
      />

      {/* Clean Numbered 4-Step Guide */}
      <div className="border-b border-[#232833] bg-[#0E1117] px-4 py-2.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 text-xs fl-enter">
        <ol className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-center gap-x-4 gap-y-1 text-[#9CA3AF]">
          <li className="flex items-center gap-1.5">
            <span className="w-4 h-4 rounded bg-[#171B23] border border-[#2B3140] text-[10px] font-mono-tech text-white inline-flex items-center justify-center shrink-0">1</span>
            <span className="text-white font-medium">Docs claim {engine.blueprint.claimedSla}% uptime</span>
          </li>
          <li className="flex items-center gap-1.5">
            <span className="w-4 h-4 rounded bg-[#171B23] border border-[#2B3140] text-[10px] font-mono-tech text-white inline-flex items-center justify-center shrink-0">2</span>
            <span>Break one dependency</span>
          </li>
          <li className="flex items-center gap-1.5">
            <span className="w-4 h-4 rounded bg-red-500/15 border border-red-500/35 text-[10px] font-mono-tech text-red-300 inline-flex items-center justify-center shrink-0">3</span>
            <span className="text-red-300">Outage spreads in 14s</span>
          </li>
          <li className="flex items-center gap-1.5">
            <span className="w-4 h-4 rounded bg-emerald-500/15 border border-emerald-500/35 text-[10px] font-mono-tech text-emerald-300 inline-flex items-center justify-center shrink-0">4</span>
            <span className="text-emerald-300">Turn on protections to hold uptime</span>
          </li>
        </ol>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => engine.runCascadeDrill()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[#1B55F5] hover:bg-blue-500 text-white transition-colors cursor-pointer"
          >
            <Play className="w-3 h-3" />
            Simulate 14s Outage
          </button>
          <button
            type="button"
            onClick={() => engine.proveResilienceComparison()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[#171B23] hover:bg-[#1F2530] text-[#E6E8EC] border border-[#2B3140] transition-colors cursor-pointer"
          >
            <BarChart3 className="w-3 h-3 text-[#9CA3AF]" />
            Compare Before / After
          </button>
        </div>
      </div>

      <main className="flex-1 flex flex-col lg:flex-row min-h-0 lg:overflow-hidden relative">
        <div className="lg:flex-1 relative shrink-0 lg:shrink bg-[#090B0E] lg:min-h-0">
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
