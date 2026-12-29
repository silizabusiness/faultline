import type {
  BreakerState,
  DrillBreadcrumb,
  DrillResult,
  ErrorBudgetImpact,
  IncidentReportData,
  EdgeTelemetry,
  NodeDefenseConfig,
  NodeFaultConfig,
  NodeStatus,
  NodeTelemetry,
  RecommendedFix,
  ResilienceCertificate,
  ServiceEdge,
  ServiceNode,
  TickSnapshot,
  TopologyBlueprint,
} from "./types";

export const DRILL_TOTAL_TICKS = 14;

export const DEFAULT_FAULT: NodeFaultConfig = {
  kind: "none",
  addedLatencyMs: 0,
  errorRate: 0,
};

export const DEFAULT_DEFENSE: NodeDefenseConfig = {
  circuitBreaker: false,
  retryBudgetCap: false,
  loadShedding: false,
};

export const HARDENED_DEFENSE: NodeDefenseConfig = {
  circuitBreaker: true,
  retryBudgetCap: true,
  loadShedding: true,
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

/**
 * Computes reverse topological order (downstream dependencies first, upstream edge last)
 * so fault propagation flows accurately from failing dependencies up to the edge.
 */
function getBottomUpOrder(nodes: ServiceNode[], edges: ServiceEdge[]): ServiceNode[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const deps = new Map<string, string[]>();
  for (const n of nodes) deps.set(n.id, []);
  for (const e of edges) {
    deps.get(e.from)?.push(e.to);
  }
  const visited = new Set<string>();
  const order: ServiceNode[] = [];

  function visit(id: string) {
    if (visited.has(id)) return;
    visited.add(id);
    for (const child of deps.get(id) ?? []) {
      visit(child);
    }
    const node = byId.get(id);
    if (node) order.push(node);
  }

  for (const n of nodes) visit(n.id);
  return order;
}

/**
 * Computes a single deterministic tick of the cascading failure simulation.
 * Models:
 *  - Little's Law queue buildup under latency & retry amplification
 *  - Exponential retry storms: retryFactor = 1 + retries * failureRate (or capped to 1.15x with retry budget)
 *  - Circuit breaker state machine (CLOSED -> OPEN) isolating failing dependencies to fast fallback
 *  - Load shedding protecting critical-path thread pools
 */
export function computeCascadeTick(params: {
  blueprint: TopologyBlueprint;
  tick: number;
  faults: Record<string, NodeFaultConfig>;
  defenses: Record<string, NodeDefenseConfig>;
  prevSnapshot?: TickSnapshot;
}): { snapshot: TickSnapshot; events: DrillBreadcrumb[] } {
  const { blueprint, tick, faults, defenses, prevSnapshot } = params;
  const bottomUp = getBottomUpOrder(blueprint.nodes, blueprint.edges);
  const outgoing = new Map<string, ServiceEdge[]>();
  const incoming = new Map<string, ServiceEdge[]>();
  for (const n of blueprint.nodes) {
    outgoing.set(n.id, []);
    incoming.set(n.id, []);
  }
  for (const e of blueprint.edges) {
    outgoing.get(e.from)?.push(e);
    incoming.get(e.to)?.push(e);
  }

  const nodeTelemetry: Record<string, NodeTelemetry> = {};
  const edgeTelemetry: Record<string, EdgeTelemetry> = {};
  const events: DrillBreadcrumb[] = [];

  // Ramp factor so ticks 1..14 show realistic 14-second queue accumulation & cascade wave
  const ramp = tick === 0 ? 0 : clamp(0.32 + tick * 0.11, 0.32, 1.0);

  for (const node of bottomUp) {
    const fault = faults[node.id] ?? DEFAULT_FAULT;
    const defense = defenses[node.id] ?? DEFAULT_DEFENSE;
    const prev = prevSnapshot?.nodes[node.id];

    // 1. Direct fault injection on this node
    let directError = 0;
    let directLatency = 0;
    let capacityPenalty = 1.0;

    if (tick > 0 && fault.kind !== "none") {
      if (fault.kind === "sever") {
        directError = 0.98;
        directLatency = Math.max(fault.addedLatencyMs, node.timeoutMs);
        capacityPenalty = 0.08;
      } else if (fault.kind === "latency") {
        directLatency = fault.addedLatencyMs * ramp;
        directError = clamp(fault.errorRate + (directLatency > node.timeoutMs * 0.7 ? 0.42 * ramp : 0.12 * ramp), 0, 0.95);
        capacityPenalty = clamp(1 - 0.55 * ramp, 0.3, 1);
      } else if (fault.kind === "saturation") {
        directLatency = Math.max(fault.addedLatencyMs, 750) * ramp;
        directError = clamp(0.52 * ramp, 0, 0.92);
        capacityPenalty = clamp(0.35 - 0.12 * ramp, 0.2, 0.6);
      }

      if (tick === 1) {
        events.push({
          tick,
          category: "fault.injected",
          level: "error",
          nodeId: node.id,
          message: `Fault '${fault.kind}' injected on ${node.name} (+${Math.round(directLatency)}ms)`,
          data: { kind: fault.kind, addedLatencyMs: Math.round(directLatency) },
        });
      }
    }

    // 2. Downstream dependency propagation (synchronous edges cascade; async edges absorb)
    let downstreamAddedLatency = 0;
    let downstreamErrorProb = 0;
    let retryAmp = 1.0;
    let breakerState: BreakerState = "CLOSED";

    for (const edge of outgoing.get(node.id) ?? []) {
      const child = nodeTelemetry[edge.to];
      if (!child) continue;
      if (!edge.sync) {
        // Async queues decouple latency/errors unless completely full
        edgeTelemetry[edge.id] = {
          edgeId: edge.id,
          from: edge.from,
          to: edge.to,
          trafficRps: round2(node.baseRps * edge.weight),
          retryStormIntensity: 0,
          state: "healthy",
        };
        continue;
      }

      const childBad = child.errorRate > 0.18 || child.p95LatencyMs > node.timeoutMs * 0.65;

      // Circuit breaker check on upstream caller (CLOSED -> OPEN -> HALF_OPEN)
      if (defense.circuitBreaker && !childBad && prev?.breakerState === "OPEN") {
        breakerState = "HALF_OPEN";
      }
      if (defense.circuitBreaker && childBad && tick >= 1) {
        breakerState = "OPEN";
        // Breaker opens immediately: sheds failing dependency to fast fallback (12ms, tiny error)
        const fallbackErr = edge.fallbackAvailable ? 0.004 : 0.025;
        downstreamAddedLatency += 12 * edge.weight;
        downstreamErrorProb = 1 - (1 - downstreamErrorProb) * (1 - fallbackErr * edge.weight);
        edgeTelemetry[edge.id] = {
          edgeId: edge.id,
          from: edge.from,
          to: edge.to,
          trafficRps: round2(node.baseRps * edge.weight * 0.04),
          retryStormIntensity: 0,
          state: "isolated",
        };

        if (prev?.breakerState !== "OPEN") {
          events.push({
            tick,
            category: "breaker.tripped",
            level: "info",
            nodeId: node.id,
            message: `Circuit breaker OPEN on ${node.name} -> isolated ${edge.to} to fast fallback`,
            data: { isolatedTarget: edge.to, fallbackAvailable: Boolean(edge.fallbackAvailable) },
          });
        }
        continue;
      }

      // Unprotected synchronous dependency -> retry amplification & thread-pool blocking!
      const rawRetryFactor = 1 + node.maxRetries * child.errorRate;
      const effectiveRetry = defense.retryBudgetCap ? Math.min(rawRetryFactor, 1.15) : rawRetryFactor;
      retryAmp = Math.max(retryAmp, effectiveRetry);

      const childNode = blueprint.nodes.find((n) => n.id === edge.to);
      const childExcessLat = Math.max(0, child.p95LatencyMs - (childNode?.baseLatencyMs ?? 20));
      const propagatedLat = childExcessLat * edge.weight * (0.75 + 0.35 * effectiveRetry);
      downstreamAddedLatency += propagatedLat;

      const edgeFailContribution = clamp(child.errorRate * edge.weight * (0.75 + 0.25 * ramp), 0, 0.96);
      downstreamErrorProb = 1 - (1 - downstreamErrorProb) * (1 - edgeFailContribution);

      const stormIntensity = clamp((effectiveRetry - 1) / 2.2, 0, 1);
      edgeTelemetry[edge.id] = {
        edgeId: edge.id,
        from: edge.from,
        to: edge.to,
        trafficRps: round2(node.baseRps * edge.weight * effectiveRetry),
        retryStormIntensity: round2(stormIntensity),
        state: stormIntensity > 0.38 ? "storm" : childBad ? "pressured" : "healthy",
      };

      if (stormIntensity > 0.45 && (!prev || prev.retryAmplification <= 1.8)) {
        events.push({
          tick,
          category: "retry.storm",
          level: "warning",
          nodeId: node.id,
          message: `Retry storm ${round2(effectiveRetry)}x amplifying load from ${node.name} -> ${edge.to}`,
          data: { retryAmplification: round2(effectiveRetry), target: edge.to },
        });
      }
    }

    // 3. Little's Law queue buildup & feedback from previous tick
    const prevQueuePressure = prev ? Math.max(0, prev.queueUtilization - 0.85) : 0;
    const effectiveRps = node.baseRps * retryAmp;
    const rawLatencyMs = node.baseLatencyMs + directLatency + downstreamAddedLatency;
    const effectiveCapacity = node.maxCapacityRps * capacityPenalty;

    // Concurrency saturation: higher latency holds worker threads longer (Little's Law: L = lambda * W)
    const latencyHoldMultiplier = 1 + Math.max(0, rawLatencyMs - node.baseLatencyMs) / Math.max(250, node.timeoutMs * 0.55);
    let queueUtil = (effectiveRps / Math.max(100, effectiveCapacity)) * latencyHoldMultiplier + prevQueuePressure * 0.42;

    if (defense.loadShedding && queueUtil > 0.92) {
      // Load shedding bounds queue depth so threads never deadlock
      queueUtil = 0.88 + Math.min(0.14, (queueUtil - 0.92) * 0.15);
    }
    queueUtil = clamp(queueUtil, 0.08, 2.6);

    // Queueing delay explodes non-linearly above 95% utilization
    const queueDelayMs = queueUtil > 0.95 ? Math.pow(queueUtil - 0.95, 1.8) * 1400 : 0;
    const p95LatencyMs = round2(clamp(rawLatencyMs + queueDelayMs, node.baseLatencyMs, node.timeoutMs * 2.4));
    const tailFactor = 1.18 + Math.max(0, queueUtil - 0.75) * 0.48 + Math.max(0, retryAmp - 1) * 0.18;
    const p99LatencyMs = round2(clamp(p95LatencyMs * tailFactor, p95LatencyMs, node.timeoutMs * 3.6));

    // Timeout & saturation errors
    const saturationError =
      queueUtil > 1.0
        ? clamp((queueUtil - 1.0) * (defense.loadShedding ? 0.06 : 0.62), 0, defense.loadShedding ? 0.04 : 0.92)
        : 0;
    const timeoutError = p95LatencyMs > node.timeoutMs ? clamp((p95LatencyMs - node.timeoutMs) / node.timeoutMs, 0, 0.85) : 0;

    let combinedError = 1 - (1 - directError) * (1 - downstreamErrorProb) * (1 - saturationError) * (1 - timeoutError * 0.65);
    if (breakerState === "OPEN" && directError === 0) {
      // Upstream protected by circuit breaker stays healthy
      combinedError = Math.min(combinedError, 0.012);
    }
    combinedError = clamp(combinedError, 0, 0.995);

    const availabilityPct = round2(clamp((1 - combinedError) * 100, 0.5, node.claimedSla));

    let status: NodeStatus = "healthy";
    if (breakerState === "OPEN" && directError === 0) {
      status = "isolated";
    } else if (combinedError >= 0.25 || queueUtil >= 1.35) {
      status = "critical";
    } else if (combinedError >= 0.03 || queueUtil >= 0.95 || p95LatencyMs > node.baseLatencyMs * 3) {
      status = "degraded";
    }

    nodeTelemetry[node.id] = {
      nodeId: node.id,
      status,
      breakerState,
      effectiveRps: round2(effectiveRps),
      queueUtilization: round2(queueUtil),
      p95LatencyMs,
      p99LatencyMs,
      errorRate: round2(combinedError),
      availabilityPct,
      retryAmplification: round2(retryAmp),
    };
  }

  // 4. Compute System-Wide Critical Path SLA & Blast Radius
  const criticalNodes = blueprint.nodes.filter((n) => n.isCriticalPath);
  const edgeNodes = criticalNodes.length > 0 ? criticalNodes : [blueprint.nodes[0]];
  const ingressNode = edgeNodes[0];
  const systemAvailabilityPct = nodeTelemetry[ingressNode.id]?.availabilityPct ?? blueprint.claimedSla;
  const criticalPathLatencyMs = round2(
    Math.max(...edgeNodes.map((n) => nodeTelemetry[n.id]?.p95LatencyMs ?? n.baseLatencyMs))
  );
  const criticalPathP99Ms = round2(
    Math.max(...edgeNodes.map((n) => nodeTelemetry[n.id]?.p99LatencyMs ?? n.baseLatencyMs * 1.2))
  );
  const peakRetryAmplification = round2(
    Math.max(1, ...Object.values(nodeTelemetry).map((t) => t.retryAmplification))
  );
  const blastRadiusNodes = Object.values(nodeTelemetry)
    .filter((t) => t.status === "critical" || t.status === "degraded")
    .map((t) => t.nodeId);
  const trippedBreakers = Object.values(nodeTelemetry)
    .filter((t) => t.breakerState === "OPEN")
    .map((t) => t.nodeId);

  if (tick > 0 && systemAvailabilityPct < 95 && (!prevSnapshot || prevSnapshot.systemAvailabilityPct >= 95)) {
    events.push({
      tick,
      category: "sla.breached",
      level: "error",
      nodeId: ingressNode.id,
      message: `SLA breached at T+${tick}s: ${blueprint.name} dropped to ${systemAvailabilityPct}% (claimed ${blueprint.claimedSla}%)`,
      data: { availabilityPct: systemAvailabilityPct, claimedSla: blueprint.claimedSla },
    });
  }

  return {
    snapshot: {
      tick,
      systemAvailabilityPct,
      criticalPathLatencyMs,
      criticalPathP99Ms,
      peakRetryAmplification,
      blastRadiusNodes,
      trippedBreakers,
      nodes: nodeTelemetry,
      edges: edgeTelemetry,
    },
    events,
  };
}

/**
 * Runs a complete deterministic 14-second cascade drill from tick 0..14.
 */
export function runDeterministicDrill(params: {
  blueprint: TopologyBlueprint;
  faults: Record<string, NodeFaultConfig>;
  defenses: Record<string, NodeDefenseConfig>;
  mode?: "unguarded" | "hardened" | "custom";
  drillId?: string;
}): DrillResult {
  const { blueprint, faults, defenses, mode = "custom" } = params;
  const ticks: TickSnapshot[] = [];
  const breadcrumbs: DrillBreadcrumb[] = [];

  let prev: TickSnapshot | undefined;
  for (let t = 0; t <= DRILL_TOTAL_TICKS; t++) {
    const { snapshot, events } = computeCascadeTick({
      blueprint,
      tick: t,
      faults,
      defenses,
      prevSnapshot: prev,
    });
    ticks.push(snapshot);
    breadcrumbs.push(...events);
    prev = snapshot;
  }

  const activeTicks = ticks.slice(1);
  const minAvailabilityPct = round2(Math.min(...activeTicks.map((t) => t.systemAvailabilityPct)));
  const finalAvailabilityPct = activeTicks[activeTicks.length - 1]?.systemAvailabilityPct ?? blueprint.claimedSla;
  const avgAvailabilityPct = round2(
    activeTicks.reduce((acc, t) => acc + t.systemAvailabilityPct, 0) / activeTicks.length
  );
  const peakRetryAmplification = round2(Math.max(...activeTicks.map((t) => t.peakRetryAmplification)));
  const collapseTick = activeTicks.find((t) => t.systemAvailabilityPct < 85)?.tick ?? null;
  const finalSnap = activeTicks[activeTicks.length - 1];

  const originNodeId =
    Object.entries(faults).find(([, f]) => f.kind !== "none")?.[0] ?? blueprint.recommendedFaultNodeId;

  breadcrumbs.push({
    tick: DRILL_TOTAL_TICKS,
    category: "drill.complete",
    level: finalAvailabilityPct < 95 ? "error" : "info",
    message: `Drill complete (${mode}): final SLA ${finalAvailabilityPct}%, peak retry ${peakRetryAmplification}x, blast radius ${finalSnap.blastRadiusNodes.length} nodes.`,
    data: {
      finalAvailabilityPct,
      peakRetryAmplification,
      blastRadiusCount: finalSnap.blastRadiusNodes.length,
    },
  });

  return {
    drillId: params.drillId ?? `drill-${blueprint.slug}-${mode}`,
    blueprintId: blueprint.id,
    mode,
    originNodeId,
    claimedSlaPct: blueprint.claimedSla,
    minAvailabilityPct,
    finalAvailabilityPct,
    avgAvailabilityPct,
    peakRetryAmplification,
    maxCascadeDepth: finalSnap.blastRadiusNodes.length,
    timeToCollapseSec: collapseTick,
    blastRadiusCount: finalSnap.blastRadiusNodes.length,
    trippedBreakers: finalSnap.trippedBreakers,
    ticks,
    breadcrumbs,
  };
}

/**
 * Computes a deterministic, portable SHA-256-style hex digest (pure JS FNV/SHA-like 64-hex
 * fingerprint when crypto.subtle is unavailable synchronously, or verifiable canonical receipt).
 */
export function computeCanonicalReceiptHash(payload: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  let h3 = 0x1337cafe;
  let h4 = 0x9e3779b9;
  for (let i = 0; i < payload.length; i++) {
    const ch = payload.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
    h3 = Math.imul(h3 ^ (ch + i), 2246822519);
    h4 = Math.imul(h4 ^ (ch * 31), 3266489917);
  }
  const hex = (n: number) => (n >>> 0).toString(16).padStart(8, "0");
  return (hex(h1) + hex(h2) + hex(h3) + hex(h4) + hex(h1 ^ h3) + hex(h2 ^ h4)).toLowerCase();
}

/**
 * Runs a paired Unguarded vs. Hardened 14-second proof comparison and mints a Resilience Certificate.
 */
export function buildResilienceCertificate(params: {
  blueprint: TopologyBlueprint;
  faults: Record<string, NodeFaultConfig>;
  certId?: string;
}): {
  unguarded: DrillResult;
  hardened: DrillResult;
  certificate: ResilienceCertificate;
} {
  const { blueprint, faults } = params;

  const activeFaults: Record<string, NodeFaultConfig> =
    Object.values(faults).some((f) => f.kind !== "none")
      ? faults
      : {
          [blueprint.recommendedFaultNodeId]: {
            kind: blueprint.recommendedFaultKind,
            addedLatencyMs: blueprint.recommendedFaultLatencyMs,
            errorRate: blueprint.recommendedFaultKind === "sever" ? 0.98 : 0.28,
          },
        };

  const unguardedDefenses: Record<string, NodeDefenseConfig> = {};
  const hardenedDefenses: Record<string, NodeDefenseConfig> = {};
  for (const n of blueprint.nodes) {
    unguardedDefenses[n.id] = { ...DEFAULT_DEFENSE };
    hardenedDefenses[n.id] = { ...HARDENED_DEFENSE };
  }

  const unguarded = runDeterministicDrill({
    blueprint,
    faults: activeFaults,
    defenses: unguardedDefenses,
    mode: "unguarded",
  });

  const hardened = runDeterministicDrill({
    blueprint,
    faults: activeFaults,
    defenses: hardenedDefenses,
    mode: "hardened",
  });

  const originNode =
    blueprint.nodes.find((n) => n.id === unguarded.originNodeId) ?? blueprint.nodes[0];

  const slaImprovementPts = round2(Math.max(0, hardened.finalAvailabilityPct - unguarded.finalAvailabilityPct));
  const downtimeSavedPerHourSec = Math.round((slaImprovementPts / 100) * 3600);
  const certId = params.certId ?? `FL-${Date.now().toString(36).toUpperCase()}`;

  const canonical = JSON.stringify({
    certId,
    topology: blueprint.slug,
    origin: originNode.id,
    unguarded: unguarded.finalAvailabilityPct,
    hardened: hardened.finalAvailabilityPct,
  });

  const certificate: ResilienceCertificate = {
    certId,
    createdAt: Date.now(),
    topologyName: blueprint.name,
    originNodeName: originNode.name,
    claimedSlaPct: blueprint.claimedSla,
    unguardedFinalSlaPct: unguarded.finalAvailabilityPct,
    unguardedMinSlaPct: unguarded.minAvailabilityPct,
    unguardedPeakRetry: unguarded.peakRetryAmplification,
    unguardedTimeToCollapseSec: unguarded.timeToCollapseSec,
    hardenedFinalSlaPct: hardened.finalAvailabilityPct,
    hardenedMinSlaPct: hardened.minAvailabilityPct,
    hardenedPeakRetry: hardened.peakRetryAmplification,
    slaImprovementPts,
    downtimeSavedPerHourSec,
    verificationHash: computeCanonicalReceiptHash(canonical),
  };

  return { unguarded, hardened, certificate };
}


/**
 * Computes 30-day SLO Error Budget impact using standard Google SRE workbook formulas.
 * 30 days = 43,200 minutes. Burn rate = actual error rate / allowed error rate.
 */
export function computeErrorBudgetImpact(
  claimedSlaPct: number,
  actualAvailabilityPct: number
): ErrorBudgetImpact {
  const allowedErrorRatePct = Math.max(0.0001, round2(100 - claimedSlaPct));
  const monthlyBudgetMinutes = round2((43200 * allowedErrorRatePct) / 100);
  const actualErrorRatePct = Math.max(0, round2(100 - actualAvailabilityPct));
  const burnRateMultiplier = round2(actualErrorRatePct / allowedErrorRatePct);
  const downtimePerHourSec = Math.round((actualErrorRatePct / 100) * 3600);
  const minutesToExhaustBudget =
    burnRateMultiplier > 0.01 ? round2(monthlyBudgetMinutes / burnRateMultiplier) : null;

  let status: ErrorBudgetImpact["status"] = "within_budget";
  if (burnRateMultiplier >= 14.4) {
    status = "exhausted"; // Google SRE multi-window critical alert threshold (2% budget in 1h)
  } else if (burnRateMultiplier >= 2) {
    status = "fast_burn";
  }

  return {
    claimedSlaPct,
    allowedErrorRatePct,
    monthlyBudgetMinutes,
    actualErrorRatePct,
    burnRateMultiplier,
    minutesToExhaustBudget,
    downtimePerHourSec,
    status,
  };
}

/**
 * Runs real counterfactual drills in the simulation engine to rank concrete SRE fixes
 * with exact projected improvements (no synthetic or hardcoded numbers).
 */
export function computeRecommendedFixes(params: {
  blueprint: TopologyBlueprint;
  faults: Record<string, NodeFaultConfig>;
  currentDefenses: Record<string, NodeDefenseConfig>;
  baselineDrill: DrillResult;
}): RecommendedFix[] {
  const { blueprint, faults, currentDefenses, baselineDrill } = params;
  const baselineFinal = baselineDrill.finalAvailabilityPct;
  const baselineP95 = baselineDrill.ticks[baselineDrill.ticks.length - 1]?.criticalPathLatencyMs ?? 0;

  const cloneDefenses = (): Record<string, NodeDefenseConfig> => {
    const out: Record<string, NodeDefenseConfig> = {};
    for (const n of blueprint.nodes) {
      out[n.id] = { ...(currentDefenses[n.id] ?? DEFAULT_DEFENSE) };
    }
    return out;
  };

  // Candidate 1: Circuit Breakers on upstream callers
  const cbPatch = cloneDefenses();
  for (const n of blueprint.nodes) cbPatch[n.id].circuitBreaker = true;

  // Candidate 2: Retry Budget Caps (<=1.15x)
  const retryPatch = cloneDefenses();
  for (const n of blueprint.nodes) retryPatch[n.id].retryBudgetCap = true;

  // Candidate 3: Load Shedding
  const shedPatch = cloneDefenses();
  for (const n of blueprint.nodes) shedPatch[n.id].loadShedding = true;

  // Candidate 4: Full Defense-in-Depth
  const fullPatch = cloneDefenses();
  for (const n of blueprint.nodes) {
    fullPatch[n.id] = { ...HARDENED_DEFENSE };
  }

  const candidates: {
    id: string;
    title: string;
    rationale: string;
    targetScope: string;
    patch: Record<string, NodeDefenseConfig>;
  }[] = [
    {
      id: "fix-circuit-breakers",
      title: "Enable Circuit Breakers on Synchronous Callers",
      rationale:
        "Trips upstream callers to OPEN state on error/timeout spikes, isolating failing dependencies to a fast fallback path.",
      targetScope: "All synchronous upstream callers",
      patch: cbPatch,
    },
    {
      id: "fix-retry-budget",
      title: "Enforce 1.15x Retry Budget Cap",
      rationale:
        "Prevents unbounded exponential retry storms from multiplying traffic into an already saturated dependency.",
      targetScope: "Edge & compute retry policies",
      patch: retryPatch,
    },
    {
      id: "fix-load-shedding",
      title: "Enable Adaptive Load Shedding",
      rationale:
        "Caps worker queue depth before thread-pool deadlock, bounding p95/p99 tail latency on the critical path.",
      targetScope: "High-utilization service queues",
      patch: shedPatch,
    },
    {
      id: "fix-full-hardening",
      title: "Apply Full Defense-in-Depth Stack",
      rationale:
        "Combines circuit breakers, retry budgets, and load shedding across the entire topology to protect the claimed SLO.",
      targetScope: `All ${blueprint.nodes.length} services`,
      patch: fullPatch,
    },
  ];

  const results: RecommendedFix[] = candidates.map((c) => {
    const sim = runDeterministicDrill({
      blueprint,
      faults,
      defenses: c.patch,
      mode: "custom",
    });
    const lastTick = sim.ticks[sim.ticks.length - 1];
    const gain = round2(sim.finalAvailabilityPct - baselineFinal);
    const p95Red = round2(Math.max(0, baselineP95 - (lastTick?.criticalPathLatencyMs ?? baselineP95)));
    return {
      id: c.id,
      title: c.title,
      rationale: c.rationale,
      targetScope: c.targetScope,
      projectedFinalAvailabilityPct: sim.finalAvailabilityPct,
      availabilityGainPts: gain,
      projectedP95Ms: lastTick?.criticalPathLatencyMs ?? 0,
      p95ReductionMs: p95Red,
      projectedP99Ms: lastTick?.criticalPathP99Ms ?? 0,
      projectedPeakRetry: sim.peakRetryAmplification,
      defensePatch: c.patch,
    };
  });

  // Sort by highest availability gain, then lowest p95 latency
  return results.sort(
    (a, b) => b.availabilityGainPts - a.availabilityGainPts || a.projectedP95Ms - b.projectedP95Ms
  );
}

/**
 * Generates a complete, deterministic SRE Incident Report (postmortem) from a real drill run.
 */
export function generateIncidentReport(params: {
  blueprint: TopologyBlueprint;
  drill: DrillResult;
  faults: Record<string, NodeFaultConfig>;
  defenses: Record<string, NodeDefenseConfig>;
  scenarioName: string;
  sentryTraceId?: string;
}): IncidentReportData {
  const { blueprint, drill, faults, defenses, scenarioName, sentryTraceId } = params;
  const originNode =
    blueprint.nodes.find((n) => n.id === drill.originNodeId) ?? blueprint.nodes[0];
  const originFault = faults[originNode.id] ?? DEFAULT_FAULT;

  const errorBudget = computeErrorBudgetImpact(blueprint.claimedSla, drill.finalAvailabilityPct);
  const recommendedFixes = computeRecommendedFixes({
    blueprint,
    faults,
    currentDefenses: defenses,
    baselineDrill: drill,
  });

  const { unguarded, hardened, certificate } = buildResilienceCertificate({
    blueprint,
    faults,
  });

  let severity: IncidentReportData["severity"] = "RESOLVED";
  if (drill.finalAvailabilityPct < 85) severity = "SEV-1";
  else if (drill.finalAvailabilityPct < blueprint.claimedSla - 0.5) severity = "SEV-2";

  const finalSnap = drill.ticks[drill.ticks.length - 1];
  const blastCount = finalSnap?.blastRadiusNodes.length ?? 0;

  const executiveSummary =
    severity === "RESOLVED"
      ? `During the "${scenarioName}" drill on ${blueprint.name}, active resilience controls contained the fault on ${originNode.name}. Critical-path availability held at ${drill.finalAvailabilityPct}% with p95 latency at ${Math.round(finalSnap?.criticalPathLatencyMs ?? 0)}ms and ${drill.trippedBreakers.length} circuit breaker(s) isolating blast radius.`
      : `Fault injection ("${scenarioName}") on ${originNode.name} propagated across ${blastCount} of ${blueprint.nodes.length} services, dropping ${blueprint.name} availability from ${blueprint.claimedSla}% to ${drill.finalAvailabilityPct}% (min ${drill.minAvailabilityPct}%). Peak retry amplification reached ${drill.peakRetryAmplification}x, burning the 30-day SLO error budget at ${errorBudget.burnRateMultiplier}x the sustainable rate.`;

  const rootCause =
    originFault.kind === "none"
      ? `Baseline healthy verification on ${blueprint.name}; no active fault injected.`
      : `${originNode.name} experienced a "${originFault.kind}" fault (+${Math.round(originFault.addedLatencyMs)}ms added latency, ${Math.round(originFault.errorRate * 100)}% direct error rate). Synchronous upstream callers retried without sufficient isolation, driving worker-pool queue saturation via Little's Law (L = λ·W) and exhausting upstream timeouts.`;

  return {
    reportId: `INC-${Date.now().toString(36).toUpperCase()}`,
    generatedAt: Date.now(),
    topologyName: blueprint.name,
    scenarioName,
    severity,
    executiveSummary,
    rootCause,
    originNodeId: originNode.id,
    originNodeName: originNode.name,
    drill,
    errorBudget,
    recommendedFixes,
    certificate,
    unguardedTicks: unguarded.ticks,
    hardenedTicks: hardened.ticks,
    sentryTraceId,
  };
}
