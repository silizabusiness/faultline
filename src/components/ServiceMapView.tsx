import React, { useState } from "react";
import {
  ArrowRight,
  Globe,
  Link2,
  Plus,
  Shield,
  Sliders,
  Trash2,
  X,
} from "lucide-react";
import { DEFAULT_DEFENSE } from "../shared/physics";
import type {
  NodeDefenseConfig,
  ServiceEdge,
  ServiceNode,
  ServiceTier,
  TopologyBlueprint,
} from "../shared/types";

interface ServiceMapViewProps {
  blueprint: TopologyBlueprint;
  defenses: Record<string, NodeDefenseConfig>;
  selectedNodeId: string;
  onSelectNode: (id: string) => void;
  onAddService: (input: {
    name: string;
    shortCode: string;
    tier: ServiceTier;
    baseLatencyMs: number;
    baseRps: number;
    maxCapacityRps: number;
    timeoutMs: number;
    maxRetries: number;
    description: string;
    connectFromNodeId?: string;
    edgeProtocol?: ServiceEdge["protocol"];
    edgeSync?: boolean;
  }) => void;
  onUpdateService: (nodeId: string, patch: Partial<ServiceNode>) => void;
  onRemoveService: (nodeId: string) => void;
  onAddEdge: (input: {
    from: string;
    to: string;
    protocol: ServiceEdge["protocol"];
    sync: boolean;
    weight: number;
    fallbackAvailable: boolean;
  }) => void;
  onRemoveEdge: (edgeId: string) => void;
  onSetDefense: (nodeId: string, cfg: NodeDefenseConfig) => void;
  onOpenImportModal: () => void;
}

const TIERS: ServiceTier[] = ["edge", "compute", "data", "external", "queue"];
const PROTOCOLS: ServiceEdge["protocol"][] = ["HTTP/2", "gRPC", "TCP", "RESP", "AMQP", "HTTPS"];

export const ServiceMapView: React.FC<ServiceMapViewProps> = ({
  blueprint,
  defenses,
  selectedNodeId,
  onSelectNode,
  onAddService,
  onUpdateService,
  onRemoveService,
  onAddEdge,
  onRemoveEdge,
  onSetDefense,
  onOpenImportModal,
}) => {
  const [showAddModal, setShowAddModal] = useState(false);
  const [newName, setNewName] = useState("");
  const [newCode, setNewCode] = useState("");
  const [newTier, setNewTier] = useState<ServiceTier>("compute");
  const [newBaseLat, setNewBaseLat] = useState(35);
  const [newTimeout, setNewTimeout] = useState(1200);
  const [newRetries, setNewRetries] = useState(2);
  const [newCapacity, setNewCapacity] = useState(2500);
  const [connectFrom, setConnectFrom] = useState(blueprint.nodes[0]?.id ?? "");

  // Edge creator state
  const [edgeTarget, setEdgeTarget] = useState("");
  const [edgeProtocol, setEdgeProtocol] = useState<ServiceEdge["protocol"]>("gRPC");
  const [edgeSync, setEdgeSync] = useState(true);
  const [edgeFallback, setEdgeFallback] = useState(false);

  const selected = blueprint.nodes.find((n) => n.id === selectedNodeId) ?? blueprint.nodes[0];
  const selectedDefense = defenses[selected.id] ?? DEFAULT_DEFENSE;

  const outgoingEdges = blueprint.edges.filter((e) => e.from === selected.id);
  const incomingEdges = blueprint.edges.filter((e) => e.to === selected.id);
  const availableTargets = blueprint.nodes.filter(
    (n) => n.id !== selected.id && !outgoingEdges.some((e) => e.to === n.id)
  );

  const handleCreateService = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    onAddService({
      name: newName.trim(),
      shortCode: (newCode.trim() || newName.trim().slice(0, 4)).toUpperCase(),
      tier: newTier,
      baseLatencyMs: newBaseLat,
      baseRps: Math.round(newCapacity * 0.45),
      maxCapacityRps: newCapacity,
      timeoutMs: newTimeout,
      maxRetries: newRetries,
      description: `${newTier} tier service added to ${blueprint.name}`,
      connectFromNodeId: connectFrom || undefined,
      edgeProtocol: "gRPC",
      edgeSync: newTier !== "queue",
    });
    setNewName("");
    setNewCode("");
    setShowAddModal(false);
  };

  const handleCreateEdge = (e: React.FormEvent) => {
    e.preventDefault();
    const targetId = edgeTarget || availableTargets[0]?.id;
    if (!targetId) return;
    onAddEdge({
      from: selected.id,
      to: targetId,
      protocol: edgeProtocol,
      sync: edgeSync,
      weight: 0.75,
      fallbackAvailable: edgeFallback,
    });
    setEdgeTarget("");
  };

  return (
    <div className="flex-1 flex flex-col min-w-0">
      {/* Header */}
      <div className="border-b border-[#212938] bg-[#11161F] px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <div>
          <h1 className="text-sm sm:text-base font-semibold text-white">
            Service Map &amp; Topology Editor
          </h1>
          <p className="text-xs text-[#94A3B8] mt-0.5">
            Add or remove services, wire synchronous vs. async dependencies, and tune timeouts, retries, and circuit breakers.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium bg-[#2563EB] hover:bg-blue-500 text-white cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Service
          </button>
          <button
            type="button"
            onClick={onOpenImportModal}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium bg-[#171E2B] hover:bg-[#1F293A] border border-[#2B364A] text-[#E6EDF3] cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5 text-blue-400" />
            Import Docs
          </button>
        </div>
      </div>

      {/* Main Grid */}
      <div className="flex-1 p-3 sm:p-4 grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Service Inventory */}
        <div className="xl:col-span-7 space-y-2.5">
          <div className="flex items-center justify-between text-xs text-[#94A3B8]">
            <span>
              <strong className="text-white">{blueprint.nodes.length}</strong> services ·{" "}
              <strong className="text-white">{blueprint.edges.length}</strong> dependencies
            </span>
            <span className="text-[11px] text-[#7D899C]">Select a service to edit</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {blueprint.nodes.map((node) => {
              const isSelected = node.id === selected.id;
              const def = defenses[node.id] ?? DEFAULT_DEFENSE;
              const activeDefCount =
                (def.circuitBreaker ? 1 : 0) + (def.retryBudgetCap ? 1 : 0) + (def.loadShedding ? 1 : 0);
              const outCount = blueprint.edges.filter((e) => e.from === node.id).length;

              return (
                <div
                  key={node.id}
                  onClick={() => onSelectNode(node.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") onSelectNode(node.id);
                  }}
                  className={`rounded-lg border p-3 text-left transition-colors cursor-pointer ${
                    isSelected
                      ? "bg-[#161E2E] border-blue-500/70"
                      : "bg-[#11161F] border-[#212938] hover:border-[#334155]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] font-mono-tech px-1.5 py-0.5 rounded bg-[#1B2332] border border-[#2C374D] text-[#94A3B8] uppercase">
                          {node.tier}
                        </span>
                        <span className="text-xs font-semibold text-white truncate">
                          {node.name}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#7D899C] mt-1 line-clamp-1">
                        {node.description}
                      </p>
                    </div>
                    {blueprint.nodes.length > 2 && (
                      <button
                        type="button"
                        aria-label={`Delete ${node.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onRemoveService(node.id);
                        }}
                        className="p-1 rounded text-[#64748B] hover:text-red-400 hover:bg-red-500/10"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="mt-2.5 pt-2 border-t border-[#1D2534] grid grid-cols-3 gap-1 text-[11px] font-mono-tech">
                    <div>
                      <span className="text-[#64748B] block text-[10px]">Timeout</span>
                      <span className="text-[#E6EDF3]">{node.timeoutMs}ms</span>
                    </div>
                    <div>
                      <span className="text-[#64748B] block text-[10px]">Retries</span>
                      <span className="text-[#E6EDF3]">{node.maxRetries}x</span>
                    </div>
                    <div>
                      <span className="text-[#64748B] block text-[10px]">Shields</span>
                      <span className={activeDefCount > 0 ? "text-emerald-400" : "text-[#94A3B8]"}>
                        {activeDefCount}/3 · {outCount}d
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Selected Service Editor */}
        <div className="xl:col-span-5 space-y-4">
          <div className="rounded-lg border border-[#212938] bg-[#11161F] p-4 space-y-4">
            <div className="flex items-center justify-between border-b border-[#1E2636] pb-3">
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-blue-400" />
                <div>
                  <div className="text-sm font-semibold text-white">{selected.name}</div>
                  <div className="text-[11px] text-[#7D899C]">
                    Service parameters &amp; resilience controls
                  </div>
                </div>
              </div>
              <span className="text-[10px] font-mono-tech px-2 py-0.5 rounded bg-[#18202E] border border-[#2A3548] text-[#94A3B8]">
                {selected.shortCode}
              </span>
            </div>

            {/* Numeric Controls */}
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-[11px] text-[#94A3B8]">Timeout (ms)</span>
                <input
                  type="number"
                  min={100}
                  max={10000}
                  step={50}
                  value={selected.timeoutMs}
                  onChange={(e) =>
                    onUpdateService(selected.id, { timeoutMs: Math.max(100, Number(e.target.value) || 100) })
                  }
                  className="w-full h-8 px-2.5 rounded bg-[#0B0E14] border border-[#252E3E] text-white font-mono-tech"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[11px] text-[#94A3B8]">Max Retries (0–8)</span>
                <input
                  type="number"
                  min={0}
                  max={8}
                  value={selected.maxRetries}
                  onChange={(e) =>
                    onUpdateService(selected.id, {
                      maxRetries: Math.max(0, Math.min(8, Number(e.target.value) || 0)),
                    })
                  }
                  className="w-full h-8 px-2.5 rounded bg-[#0B0E14] border border-[#252E3E] text-white font-mono-tech"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[11px] text-[#94A3B8]">Base Latency (ms)</span>
                <input
                  type="number"
                  min={2}
                  max={2000}
                  value={selected.baseLatencyMs}
                  onChange={(e) =>
                    onUpdateService(selected.id, { baseLatencyMs: Math.max(2, Number(e.target.value) || 2) })
                  }
                  className="w-full h-8 px-2.5 rounded bg-[#0B0E14] border border-[#252E3E] text-white font-mono-tech"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[11px] text-[#94A3B8]">Max Capacity (RPS)</span>
                <input
                  type="number"
                  min={100}
                  max={50000}
                  step={100}
                  value={selected.maxCapacityRps}
                  onChange={(e) =>
                    onUpdateService(selected.id, {
                      maxCapacityRps: Math.max(100, Number(e.target.value) || 100),
                    })
                  }
                  className="w-full h-8 px-2.5 rounded bg-[#0B0E14] border border-[#252E3E] text-white font-mono-tech"
                />
              </label>
            </div>

            {/* Protections */}
            <div className="space-y-2 pt-2 border-t border-[#1E2636]">
              <div className="flex items-center gap-1.5 text-xs font-medium text-white">
                <Shield className="w-3.5 h-3.5 text-emerald-400" />
                Resilience Controls
              </div>
              {(
                [
                  ["circuitBreaker", "Circuit Breaker", "Trips OPEN on downstream errors/timeouts"],
                  ["retryBudgetCap", "Retry Budget Cap (1.15x)", "Prevents exponential retry amplification"],
                  ["loadShedding", "Adaptive Load Shedding", "Caps worker queue depth to protect p99"],
                ] as const
              ).map(([key, label, desc]) => (
                <label
                  key={key}
                  className="flex items-center justify-between gap-2 p-2 rounded-md bg-[#0D1118] border border-[#1E2636] cursor-pointer"
                >
                  <div>
                    <div className="text-xs text-white font-medium">{label}</div>
                    <div className="text-[11px] text-[#7D899C]">{desc}</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={selectedDefense[key]}
                    onChange={(e) =>
                      onSetDefense(selected.id, { ...selectedDefense, [key]: e.target.checked })
                    }
                    className="h-4 w-4 accent-blue-500 rounded"
                  />
                </label>
              ))}
            </div>

            {/* Dependencies */}
            <div className="space-y-2.5 pt-2 border-t border-[#1E2636]">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-medium text-white">
                  <Link2 className="w-3.5 h-3.5 text-blue-400" />
                  Outgoing Dependencies ({outgoingEdges.length})
                </span>
                <span className="text-[11px] text-[#7D899C]">
                  {incomingEdges.length} upstream caller(s)
                </span>
              </div>

              {outgoingEdges.length === 0 ? (
                <div className="text-xs text-[#7D899C] py-2">
                  Leaf service (no outgoing dependencies).
                </div>
              ) : (
                <div className="space-y-1.5">
                  {outgoingEdges.map((edge) => {
                    const target = blueprint.nodes.find((n) => n.id === edge.to);
                    return (
                      <div
                        key={edge.id}
                        className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-md bg-[#0D1118] border border-[#1E2636] text-xs"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <ArrowRight className="w-3.5 h-3.5 text-[#7D899C] shrink-0" />
                          <span className="text-white font-medium truncate">
                            {target?.name ?? edge.to}
                          </span>
                          <span
                            className={`text-[10px] font-mono-tech px-1.5 py-0.5 rounded border ${
                              edge.sync
                                ? "bg-amber-500/10 text-amber-300 border-amber-500/30"
                                : "bg-blue-500/10 text-blue-300 border-blue-500/30"
                            }`}
                          >
                            {edge.sync ? "SYNC" : "ASYNC"}
                          </span>
                          <span className="text-[10px] font-mono-tech text-[#7D899C]">
                            {edge.protocol}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => onRemoveEdge(edge.id)}
                          aria-label={`Remove dependency to ${target?.name ?? edge.to}`}
                          className="p-1 rounded text-[#64748B] hover:text-red-400"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Add Dependency Form */}
              {availableTargets.length > 0 && (
                <form onSubmit={handleCreateEdge} className="pt-2 space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      aria-label="Target service"
                      value={edgeTarget || availableTargets[0].id}
                      onChange={(e) => setEdgeTarget(e.target.value)}
                      className="h-8 px-2 rounded bg-[#0B0E14] border border-[#252E3E] text-xs text-white"
                    >
                      {availableTargets.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Edge protocol"
                      value={edgeProtocol}
                      onChange={(e) => setEdgeProtocol(e.target.value as ServiceEdge["protocol"])}
                      className="h-8 px-2 rounded bg-[#0B0E14] border border-[#252E3E] text-xs text-white"
                    >
                      {PROTOCOLS.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-3 text-[#94A3B8]">
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={edgeSync}
                          onChange={(e) => setEdgeSync(e.target.checked)}
                          className="accent-blue-500"
                        />
                        Sync call
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={edgeFallback}
                          onChange={(e) => setEdgeFallback(e.target.checked)}
                          className="accent-blue-500"
                        />
                        Fallback
                      </label>
                    </div>
                    <button
                      type="submit"
                      className="h-7 px-2.5 rounded bg-[#171E2B] hover:bg-[#1F293A] border border-[#2B364A] text-xs text-white cursor-pointer"
                    >
                      + Add Link
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Add Service Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-lg border border-[#2B364A] bg-[#11161F] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">Add Service to Topology</h2>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-1 rounded text-[#7D899C] hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateService} className="space-y-3 text-xs">
              <div className="grid grid-cols-3 gap-2">
                <label className="col-span-2 space-y-1">
                  <span className="text-[#94A3B8]">Service Name</span>
                  <input
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="e.g. Inventory Lock API"
                    className="w-full h-8 px-2.5 rounded bg-[#0B0E14] border border-[#252E3E] text-white"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#94A3B8]">Code</span>
                  <input
                    type="text"
                    value={newCode}
                    onChange={(e) => setNewCode(e.target.value)}
                    placeholder="INV"
                    className="w-full h-8 px-2.5 rounded bg-[#0B0E14] border border-[#252E3E] text-white font-mono-tech uppercase"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-[#94A3B8]">Tier</span>
                  <select
                    value={newTier}
                    onChange={(e) => setNewTier(e.target.value as ServiceTier)}
                    className="w-full h-8 px-2 rounded bg-[#0B0E14] border border-[#252E3E] text-white"
                  >
                    {TIERS.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[#94A3B8]">Called By (Upstream)</span>
                  <select
                    value={connectFrom}
                    onChange={(e) => setConnectFrom(e.target.value)}
                    className="w-full h-8 px-2 rounded bg-[#0B0E14] border border-[#252E3E] text-white"
                  >
                    <option value="">None (standalone)</option>
                    {blueprint.nodes.map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-[#94A3B8]">Base Latency (ms)</span>
                  <input
                    type="number"
                    value={newBaseLat}
                    onChange={(e) => setNewBaseLat(Number(e.target.value) || 10)}
                    className="w-full h-8 px-2.5 rounded bg-[#0B0E14] border border-[#252E3E] text-white font-mono-tech"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#94A3B8]">Timeout (ms)</span>
                  <input
                    type="number"
                    value={newTimeout}
                    onChange={(e) => setNewTimeout(Number(e.target.value) || 1000)}
                    className="w-full h-8 px-2.5 rounded bg-[#0B0E14] border border-[#252E3E] text-white font-mono-tech"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#94A3B8]">Max Retries</span>
                  <input
                    type="number"
                    min={0}
                    max={8}
                    value={newRetries}
                    onChange={(e) => setNewRetries(Number(e.target.value) || 0)}
                    className="w-full h-8 px-2.5 rounded bg-[#0B0E14] border border-[#252E3E] text-white font-mono-tech"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#94A3B8]">Max Capacity (RPS)</span>
                  <input
                    type="number"
                    value={newCapacity}
                    onChange={(e) => setNewCapacity(Number(e.target.value) || 1000)}
                    className="w-full h-8 px-2.5 rounded bg-[#0B0E14] border border-[#252E3E] text-white font-mono-tech"
                  />
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="h-8 px-3 rounded bg-[#171E2B] border border-[#2B364A] text-[#94A3B8]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="h-8 px-3 rounded bg-[#2563EB] hover:bg-blue-500 text-white font-medium cursor-pointer"
                >
                  Add Service
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
