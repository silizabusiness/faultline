import type { NodeFaultConfig, ScenarioDefinition, ServiceNode, TopologyBlueprint } from "./types";

export const SRE_SCENARIOS: ScenarioDefinition[] = [
  {
    id: "redis-slow",
    name: "Redis / Cache Latency Spike",
    shortName: "Cache Slowdown",
    category: "cache",
    severity: "SEV-1",
    summary:
      "Primary session or lookup cache stalls at +1,450ms due to single-threaded CPU saturation or GC pause, triggering upstream retry storms.",
    realWorldRef: "Classic cache-stampede & thread-pool exhaustion cascade",
    faultKind: "latency",
    addedLatencyMs: 1450,
    errorRate: 0.28,
    preferredTiers: ["data"],
    nameHints: ["redis", "cache", "session", "vector", "store"],
  },
  {
    id: "region-down",
    name: "Availability Zone / Region Outage",
    shortName: "Region Down",
    category: "region",
    severity: "SEV-1",
    summary:
      "Hard network partition severs a core database or compute tier (98% packet loss), testing whether circuit breakers fail fast to fallbacks.",
    realWorldRef: "Single-AZ power/network blackhole without graceful isolation",
    faultKind: "sever",
    addedLatencyMs: 2400,
    errorRate: 0.98,
    preferredTiers: ["data", "compute"],
    nameHints: ["postgres", "ledger", "db", "store", "core", "orchestrator"],
  },
  {
    id: "bad-deploy",
    name: "Bad Deploy / Thread-Pool Saturation",
    shortName: "Bad Deploy",
    category: "deploy",
    severity: "SEV-1",
    summary:
      "Canary rollout leaks connections on a core compute service, cutting effective capacity by 65% and spiking p99 tail latency.",
    realWorldRef: "Connection-pool leak or N+1 query regression after deploy",
    faultKind: "saturation",
    addedLatencyMs: 920,
    errorRate: 0.52,
    preferredTiers: ["compute"],
    nameHints: ["checkout", "orchestrator", "auth", "router", "payment", "engine"],
  },
  {
    id: "dns-stall",
    name: "DNS Resolution & Ingress Stall",
    shortName: "DNS Stall",
    category: "dns",
    severity: "SEV-2",
    summary:
      "Recursive DNS or edge gateway lookups stall by +1,100ms, inflating handshake time across all downstream synchronous calls.",
    realWorldRef: "CoreDNS / ingress resolver timeout cascade",
    faultKind: "latency",
    addedLatencyMs: 1100,
    errorRate: 0.22,
    preferredTiers: ["edge", "compute"],
    nameHints: ["gateway", "gw", "edge", "cdn", "ingress", "auth"],
  },
  {
    id: "third-party-api",
    name: "Third-Party Provider Outage",
    shortName: "3rd-Party API",
    category: "third_party",
    severity: "SEV-1",
    summary:
      "External payment processor, fraud API, or LLM provider returns 503s and hangs until client timeout, dragging down synchronous callers.",
    realWorldRef: "Upstream SaaS/PSP outage without bulkhead or circuit breaker",
    faultKind: "sever",
    addedLatencyMs: 2200,
    errorRate: 0.95,
    preferredTiers: ["external", "data"],
    nameHints: ["stripe", "psp", "visa", "llm", "provider", "external", "fraud", "tax", "payment"],
  },
];

/**
 * Resolves the best target ServiceNode in any topology (preset, custom-edited, or Firecrawl-imported)
 * for a given SRE scenario.
 */
export function resolveScenarioTargetNode(
  blueprint: TopologyBlueprint,
  scenario: ScenarioDefinition
): ServiceNode {
  const nodes = blueprint.nodes;
  if (nodes.length === 0) {
    throw new Error("Topology has no services");
  }

  // 1. Score by name hint + preferred tier
  let best = nodes[0];
  let bestScore = -1;

  for (const node of nodes) {
    const hay = `${node.id} ${node.name} ${node.shortCode} ${node.description}`.toLowerCase();
    let score = 0;
    const tierIdx = scenario.preferredTiers.indexOf(node.tier);
    if (tierIdx === 0) score += 6;
    else if (tierIdx > 0) score += 3;

    for (const hint of scenario.nameHints) {
      if (hay.includes(hint)) score += 5;
    }

    // Prefer non-ingress nodes for non-DNS scenarios so cascades visibly propagate upstream
    if (scenario.category !== "dns" && node.id === nodes[0].id) {
      score -= 4;
    }

    if (score > bestScore) {
      bestScore = score;
      best = node;
    }
  }

  return best;
}

export function buildScenarioFaultMap(
  blueprint: TopologyBlueprint,
  scenario: ScenarioDefinition
): { targetNode: ServiceNode; faults: Record<string, NodeFaultConfig> } {
  const targetNode = resolveScenarioTargetNode(blueprint, scenario);
  const faults: Record<string, NodeFaultConfig> = {};
  for (const n of blueprint.nodes) {
    faults[n.id] =
      n.id === targetNode.id
        ? {
            kind: scenario.faultKind,
            addedLatencyMs: scenario.addedLatencyMs,
            errorRate: scenario.errorRate,
          }
        : { kind: "none", addedLatencyMs: 0, errorRate: 0 };
  }
  return { targetNode, faults };
}
