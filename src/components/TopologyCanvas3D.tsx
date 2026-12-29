import React, { useMemo } from "react";
import { AlertTriangle, CheckCircle2, ShieldCheck } from "lucide-react";
import type {
  NodeDefenseConfig,
  NodeFaultConfig,
  NodeStatus,
  ServiceNode,
  TickSnapshot,
  TopologyBlueprint,
} from "../shared/types";

interface TopologyCanvas3DProps {
  blueprint: TopologyBlueprint;
  snapshot: TickSnapshot;
  faults: Record<string, NodeFaultConfig>;
  defenses: Record<string, NodeDefenseConfig>;
  selectedNodeId: string;
  onSelectNode: (nodeId: string) => void;
}

function statusMeta(status: NodeStatus, breakerOpen: boolean) {
  if (breakerOpen) {
    return {
      dot: "bg-emerald-400",
      border: "border-emerald-500/45",
      badge: "bg-emerald-500/10 text-emerald-300 border-emerald-500/30",
      label: "Protected",
    };
  }
  switch (status) {
    case "critical":
      return {
        dot: "bg-red-500",
        border: "border-red-500/60",
        badge: "bg-red-500/15 text-red-300 border-red-500/35",
        label: "Down",
      };
    case "degraded":
      return {
        dot: "bg-amber-400",
        border: "border-amber-500/50",
        badge: "bg-amber-500/15 text-amber-300 border-amber-500/35",
        label: "Degraded",
      };
    case "isolated":
      return {
        dot: "bg-emerald-400",
        border: "border-emerald-500/45",
        badge: "bg-emerald-500/10 text-emerald-300 border-emerald-500/30",
        label: "Protected",
      };
    default:
      return {
        dot: "bg-emerald-400",
        border: "border-[#232833]",
        badge: "bg-emerald-500/10 text-emerald-300 border-emerald-500/25",
        label: "Healthy",
      };
  }
}

interface PositionedNode {
  node: ServiceNode;
  col: number;
  x: number; // center x in 0..1000 SVG space
  y: number; // center y in 0..540 SVG space
}

export const TopologyCanvas3D: React.FC<TopologyCanvas3DProps> = ({
  blueprint,
  snapshot,
  faults,
  selectedNodeId,
  onSelectNode,
}) => {
  // Group nodes into clean left-to-right columns so labels never overlap
  const layout = useMemo(() => {
    const sortedByX = [...blueprint.nodes].sort((a, b) => a.position[0] - b.position[0]);
    const columns: ServiceNode[][] = [];
    for (const node of sortedByX) {
      const lastCol = columns[columns.length - 1];
      if (!lastCol || Math.abs(node.position[0] - lastCol[0].position[0]) > 1.7 || lastCol.length >= 3) {
        columns.push([node]);
      } else {
        lastCol.push(node);
      }
    }
    for (const col of columns) {
      col.sort((a, b) => a.position[2] - b.position[2]);
    }

    const W = 1000;
    const H = 540;
    const padX = 110;
    const colCount = Math.max(1, columns.length);
    const stepX = colCount === 1 ? 0 : (W - padX * 2) / (colCount - 1);

    const positioned: PositionedNode[] = [];
    const byId = new Map<string, PositionedNode>();

    columns.forEach((colNodes, cIdx) => {
      const cx = colCount === 1 ? W / 2 : padX + cIdx * stepX;
      const rowCount = colNodes.length;
      const padY = rowCount === 1 ? H / 2 : 95;
      const stepY = rowCount === 1 ? 0 : (H - padY * 2) / (rowCount - 1);
      colNodes.forEach((node, rIdx) => {
        const cy = rowCount === 1 ? H / 2 : padY + rIdx * stepY;
        const p: PositionedNode = { node, col: cIdx, x: cx, y: cy };
        positioned.push(p);
        byId.set(node.id, p);
      });
    });

    return { positioned, byId, W, H };
  }, [blueprint]);

  // Build downstream labels for mobile vertical dependency list
  const callsByNode = useMemo(() => {
    const map = new Map<string, string[]>();
    const nameById = new Map(blueprint.nodes.map((n) => [n.id, n.shortCode]));
    for (const edge of blueprint.edges) {
      const list = map.get(edge.from) ?? [];
      const target = nameById.get(edge.to);
      if (target && !list.includes(target)) list.push(target);
      map.set(edge.from, list);
    }
    return map;
  }, [blueprint]);

  // Plain-English live outage caption ("Redis down → Checkout failing → 38% of requests lost")
  const caption = useMemo(() => {
    const lossPct = Math.max(0, 100 - snapshot.systemAvailabilityPct);
    const faultedNodes = blueprint.nodes.filter((n) => {
      const f = faults[n.id];
      return f && f.kind !== "none";
    });
    const criticalNodes = blueprint.nodes.filter(
      (n) => snapshot.nodes[n.id]?.status === "critical"
    );
    const degradedNodes = blueprint.nodes.filter(
      (n) => snapshot.nodes[n.id]?.status === "degraded"
    );
    const openBreakers = blueprint.nodes.filter(
      (n) => snapshot.nodes[n.id]?.breakerState === "OPEN"
    );

    if (criticalNodes.length === 0 && degradedNodes.length === 0 && faultedNodes.length === 0) {
      return {
        tone: "healthy" as const,
        text: `All ${blueprint.nodes.length} services healthy · ${snapshot.systemAvailabilityPct.toFixed(2)}% uptime · Click any service or run the 14s outage simulation.`,
      };
    }

    if (openBreakers.length > 0 && lossPct < 5) {
      const names = openBreakers.slice(0, 2).map((n) => n.name).join(", ");
      return {
        tone: "protected" as const,
        text: `Circuit breaker active on ${names} · Fault isolated · ${snapshot.systemAvailabilityPct.toFixed(2)}% uptime held.`,
      };
    }

    const origin = faultedNodes[0] ?? criticalNodes[0] ?? degradedNodes[0];
    const originState =
      faults[origin.id]?.kind === "sever"
        ? "down"
        : faults[origin.id]?.kind === "latency"
          ? "slow"
          : "failing";

    const chain: string[] = [`${origin.name} ${originState}`];
    const affected = [...criticalNodes, ...degradedNodes].filter((n) => n.id !== origin.id);
    for (const n of affected.slice(0, 2)) {
      const st = snapshot.nodes[n.id]?.status === "critical" ? "failing" : "degraded";
      chain.push(`${n.name} ${st}`);
    }
    if (lossPct >= 0.5) {
      chain.push(`${lossPct.toFixed(1)}% of traffic lost`);
    }
    return {
      tone: criticalNodes.length > 0 || lossPct >= 5 ? ("critical" as const) : ("degraded" as const),
      text: chain.join(" → "),
    };
  }, [blueprint, snapshot, faults]);

  const cardW = 178;
  const cardH = 74;

  return (
    <div className="w-full h-full flex flex-col bg-[#090B0E] select-none">
      {/* Plain-English Live Status Caption */}
      <div
        className={`px-4 py-2.5 border-b text-xs flex items-center gap-2.5 ${
          caption.tone === "critical"
            ? "bg-red-950/35 border-red-500/35 text-red-200"
            : caption.tone === "degraded"
              ? "bg-amber-950/30 border-amber-500/30 text-amber-200"
              : caption.tone === "protected"
                ? "bg-emerald-950/30 border-emerald-500/30 text-emerald-200"
                : "bg-[#0E1117] border-[#232833] text-[#D1D5DB]"
        }`}
      >
        {caption.tone === "critical" || caption.tone === "degraded" ? (
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-red-400" />
        ) : caption.tone === "protected" ? (
          <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
        ) : (
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
        )}
        <span className="font-medium leading-snug">{caption.text}</span>
      </div>

      {/* DESKTOP (>= 768px): Grafana-Style 2D Node Graph (No Hexagons, Zero Overlap) */}
      <div className="hidden md:flex flex-1 items-center justify-center p-4 overflow-hidden">
        <div className="relative w-full h-full max-w-[1060px] max-h-[580px]">
          <svg
            viewBox={`0 0 ${layout.W} ${layout.H}`}
            className="w-full h-full overflow-visible"
            role="img"
            aria-label="Service dependency graph"
          >
            <defs>
              <marker id="arrow-healthy" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#475569" />
              </marker>
              <marker id="arrow-pressured" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#F59E0B" />
              </marker>
              <marker id="arrow-storm" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#EF4444" />
              </marker>
              <marker id="arrow-isolated" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#10B981" />
              </marker>
            </defs>

            {/* Dependency Edges */}
            {blueprint.edges.map((edge) => {
              const from = layout.byId.get(edge.from);
              const to = layout.byId.get(edge.to);
              if (!from || !to) return null;

              const et = snapshot.edges[edge.id];
              const state = et?.state ?? "healthy";

              const startX = from.x + (to.x >= from.x ? cardW / 2 : -cardW / 2);
              const startY = from.y;
              const endX = to.x + (to.x >= from.x ? -cardW / 2 - 4 : cardW / 2 + 4);
              const endY = to.y;
              const midX = (startX + endX) / 2;
              const pathD = `M ${startX} ${startY} C ${midX} ${startY}, ${midX} ${endY}, ${endX} ${endY}`;

              const stroke =
                state === "storm"
                  ? "#EF4444"
                  : state === "pressured"
                    ? "#F59E0B"
                    : state === "isolated"
                      ? "#10B981"
                      : "#334155";

              const markerEnd = `url(#arrow-${state})`;

              return (
                <path
                  key={edge.id}
                  d={pathD}
                  fill="none"
                  stroke={stroke}
                  strokeWidth={state === "storm" ? 2.6 : state === "pressured" ? 2 : 1.5}
                  strokeDasharray={state === "isolated" ? "5 5" : state === "storm" ? "8 4" : undefined}
                  markerEnd={markerEnd}
                  className={state === "storm" ? "fl-edge-storm" : undefined}
                />
              );
            })}

            {/* Service Nodes (Plain Rounded Rectangles) */}
            {layout.positioned.map(({ node, x, y }) => {
              const tel = snapshot.nodes[node.id];
              const status: NodeStatus = tel?.status ?? "healthy";
              const breakerOpen = tel?.breakerState === "OPEN";
              const selected = node.id === selectedNodeId;
              const meta = statusMeta(status, breakerOpen);

              const fill =
                status === "critical"
                  ? "#1D1014"
                  : status === "degraded"
                    ? "#1B160D"
                    : "#11141A";

              const stroke = selected
                ? "#3B82F6"
                : breakerOpen
                  ? "#10B981"
                  : status === "critical"
                    ? "#EF4444"
                    : status === "degraded"
                      ? "#F59E0B"
                      : "#262C38";

              const dotColor = breakerOpen
                ? "#10B981"
                : status === "critical"
                  ? "#EF4444"
                  : status === "degraded"
                    ? "#F59E0B"
                    : "#10B981";

              const lat = Math.round(tel?.p95LatencyMs ?? node.baseLatencyMs);
              const avail = (tel?.availabilityPct ?? 100).toFixed(1);

              return (
                <g
                  key={node.id}
                  transform={`translate(${x - cardW / 2}, ${y - cardH / 2})`}
                  onClick={() => onSelectNode(node.id)}
                  className="cursor-pointer"
                >
                  <rect
                    width={cardW}
                    height={cardH}
                    rx={8}
                    ry={8}
                    fill={fill}
                    stroke={stroke}
                    strokeWidth={selected ? 2 : 1.25}
                  />
                  {/* Status dot */}
                  <circle cx={14} cy={20} r={4.5} fill={dotColor} />
                  {/* Service Name */}
                  <text
                    x={26}
                    y={24}
                    fill="#F3F4F6"
                    fontSize={12}
                    fontWeight={600}
                    fontFamily="Inter, system-ui, sans-serif"
                  >
                    {node.name.length > 19 ? node.name.slice(0, 18) + "…" : node.name}
                  </text>
                  {/* Status badge text */}
                  <text
                    x={14}
                    y={44}
                    fill={
                      status === "critical"
                        ? "#FCA5A5"
                        : status === "degraded"
                          ? "#FCD34D"
                          : breakerOpen
                            ? "#6EE7B7"
                            : "#9CA3AF"
                    }
                    fontSize={10.5}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {node.shortCode} · {meta.label}
                  </text>
                  {/* Live Latency & Availability */}
                  <text
                    x={14}
                    y={62}
                    fill="#E5E7EB"
                    fontSize={11}
                    fontWeight={600}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {lat} ms
                  </text>
                  <text
                    x={cardW - 12}
                    y={62}
                    textAnchor="end"
                    fill={
                      Number(avail) < 90
                        ? "#F87171"
                        : Number(avail) < 99
                          ? "#FBBF24"
                          : "#34D399"
                    }
                    fontSize={11}
                    fontWeight={600}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {avail}%
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      {/* MOBILE (< 768px): Clean Vertical Dependency List (Zero Overlap, Full Width) */}
      <div className="md:hidden p-3 space-y-2">
        <div className="flex items-center justify-between text-[11px] text-[#9CA3AF] px-1">
          <span>Services ({blueprint.nodes.length}) · tap to inspect or break</span>
          <span className="font-mono-tech">Latency / Uptime</span>
        </div>
        <div className="space-y-1.5">
          {blueprint.nodes.map((node) => {
            const tel = snapshot.nodes[node.id];
            const status: NodeStatus = tel?.status ?? "healthy";
            const breakerOpen = tel?.breakerState === "OPEN";
            const selected = node.id === selectedNodeId;
            const meta = statusMeta(status, breakerOpen);
            const downstream = callsByNode.get(node.id) ?? [];
            const lat = Math.round(tel?.p95LatencyMs ?? node.baseLatencyMs);
            const avail = (tel?.availabilityPct ?? 100).toFixed(1);

            return (
              <button
                key={node.id}
                type="button"
                onClick={() => onSelectNode(node.id)}
                className={`w-full text-left px-3 py-2.5 rounded-lg border transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                  selected
                    ? "bg-[#151A24] border-blue-500"
                    : status === "critical"
                      ? "bg-[#1B1014] border-red-500/50"
                      : status === "degraded"
                        ? "bg-[#1A150D] border-amber-500/45"
                        : "bg-[#11141A] border-[#232833]"
                }`}
              >
                <div className="min-w-0 flex items-center gap-2.5">
                  <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${meta.dot}`} />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white truncate">{node.name}</div>
                    <div className="text-[11px] text-[#9CA3AF] font-mono-tech truncate">
                      {meta.label}
                      {downstream.length > 0 ? ` · calls ${downstream.join(", ")}` : " · leaf service"}
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0 font-mono-tech">
                  <div className="text-xs font-semibold text-[#E6E8EC]">{lat} ms</div>
                  <div
                    className={`text-[11px] ${
                      Number(avail) < 90
                        ? "text-red-400"
                        : Number(avail) < 99
                          ? "text-amber-300"
                          : "text-emerald-400"
                    }`}
                  >
                    {avail}%
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
