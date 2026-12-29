import React, { useState } from "react";
import { AppShell } from "./components/AppShell";
import { LiveSimView } from "./components/LiveSimView";
import { ServiceMapView } from "./components/ServiceMapView";
import { ScenariosView } from "./components/ScenariosView";
import { IncidentReportView } from "./components/IncidentReportView";
import { HistoryView } from "./components/HistoryView";
import { FirecrawlImportModal } from "./components/FirecrawlImportModal";
import { ResilienceCertificateModal } from "./components/ResilienceCertificateModal";
import { useFaultlineEngine } from "./lib/engineAdapter";
import type { AppView } from "./shared/types";

export function App() {
  const engine = useFaultlineEngine();
  const [activeView, setActiveView] = useState<AppView>("sim");
  const [importOpen, setImportOpen] = useState(false);

  return (
    <AppShell
      activeView={activeView}
      onChangeView={setActiveView}
      blueprints={engine.blueprints}
      activeBlueprint={engine.blueprint}
      roomCode={engine.roomCode}
      participants={engine.participants}
      convexConnected={engine.convexConnected}
      globalMetrics={engine.globalMetrics}
      latestReport={engine.latestReport}
      historyCount={engine.history.length}
      onSelectBlueprint={engine.selectBlueprint}
      onOpenImportModal={() => setImportOpen(true)}
    >
      {activeView === "sim" && (
        <LiveSimView
          blueprint={engine.blueprint}
          snapshot={engine.currentSnapshot}
          errorBudget={engine.errorBudget}
          tickHistory={engine.tickHistory}
          currentTick={engine.currentTick}
          isRunning={engine.isRunning}
          allHardened={engine.allHardened}
          faults={engine.faults}
          defenses={engine.defenses}
          selectedNodeId={engine.selectedNodeId}
          breadcrumbs={engine.breadcrumbs}
          sentryTraces={engine.sentryTraces}
          voiceLog={engine.voiceLog}
          onSelectNode={engine.setSelectedNodeId}
          onSetFault={engine.setNodeFault}
          onSetDefense={engine.setNodeDefense}
          onDispatchSentry={engine.dispatchManualSentryTrace}
          onRunDrill={(mode) => engine.runCascadeDrill(mode)}
          onHardenAll={engine.hardenAll}
          onProveResilience={() => engine.proveResilienceComparison()}
          onReset={engine.resetTopology}
          onExecuteCommand={engine.executeIncidentCommand}
          onOpenReport={() => setActiveView("report")}
        />
      )}

      {activeView === "map" && (
        <ServiceMapView
          blueprint={engine.blueprint}
          defenses={engine.defenses}
          selectedNodeId={engine.selectedNodeId}
          onSelectNode={engine.setSelectedNodeId}
          onAddService={engine.addServiceNode}
          onUpdateService={engine.updateServiceNode}
          onRemoveService={engine.removeServiceNode}
          onAddEdge={engine.addServiceEdge}
          onRemoveEdge={engine.removeServiceEdge}
          onSetDefense={engine.setNodeDefense}
          onOpenImportModal={() => setImportOpen(true)}
        />
      )}

      {activeView === "scenarios" && (
        <ScenariosView
          blueprint={engine.blueprint}
          scenarios={engine.scenarios}
          activeScenarioId={engine.activeScenarioId}
          onRunScenario={(id, mode) => {
            setActiveView("sim");
            engine.runScenario(id, mode);
          }}
          onCompareScenario={(id) => {
            engine.proveResilienceComparison(id);
            setActiveView("report");
          }}
        />
      )}

      {activeView === "report" && (
        <IncidentReportView
          report={engine.latestReport}
          onApplyFixAndRerun={(patch, label) => {
            setActiveView("sim");
            engine.applyFixAndRerun(patch, label);
          }}
          onRunNewDrill={() => {
            setActiveView("sim");
            engine.runCascadeDrill("unguarded");
          }}
        />
      )}

      {activeView === "history" && (
        <HistoryView
          history={engine.history}
          convexConnected={engine.convexConnected}
          roomCode={engine.roomCode}
          globalMetrics={engine.globalMetrics}
          sentryTraces={engine.sentryTraces}
          voiceLog={engine.voiceLog}
          onViewReport={(entry) => {
            engine.setLatestReport(entry.report);
            setActiveView("report");
          }}
          onRerunScenario={(id, mode) => {
            setActiveView("sim");
            engine.runScenario(id, mode);
          }}
          onOpenImportModal={() => setImportOpen(true)}
        />
      )}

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
    </AppShell>
  );
}

export default App;
