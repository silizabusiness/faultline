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

  const selectedNode =
    engine.blueprint.nodes.find((n) => n.id === engine.selectedNodeId) ??
    engine.blueprint.nodes[0];

  return (
    <div className="h-screen w-screen flex flex-col bg-[#06080D] text-slate-100 overflow-hidden">
      <HeaderBar
        blueprints={engine.blueprints}
        activeBlueprint={engine.blueprint}
        roomCode={engine.roomCode}
        participants={engine.participants}
        convexConnected={engine.convexConnected}
        onSelectBlueprint={engine.selectBlueprint}
        onOpenImportModal={() => setImportOpen(true)}
      />

      <main className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden relative">
        <div className="flex-1 relative min-h-[340px]">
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
