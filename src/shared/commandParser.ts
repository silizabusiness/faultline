import type { ParsedVoiceCommand, TopologyBlueprint } from "./types";

function findNodeMatch(text: string, blueprint: TopologyBlueprint) {
  const lower = text.toLowerCase();
  for (const node of blueprint.nodes) {
    const tokens = [
      node.id.toLowerCase(),
      node.shortCode.toLowerCase(),
      node.name.toLowerCase(),
      ...node.name.toLowerCase().split(/[\s/-]+/).filter((w) => w.length >= 3),
    ];
    if (tokens.some((tok) => lower.includes(tok))) {
      return node;
    }
  }
  return undefined;
}

export function parseIncidentCommand(
  transcript: string,
  blueprint: TopologyBlueprint
): ParsedVoiceCommand {
  const cleaned = transcript.trim();
  const lower = cleaned.toLowerCase();

  if (/\b(reset|restore|clear|heal all|healthy)\b/.test(lower)) {
    return {
      rawTranscript: cleaned,
      action: "reset",
      summary: "Reset topology: cleared all injected faults and restored healthy baseline.",
    };
  }

  if (/\b(harden all|arm all|enable all|protect all|shield all)\b/.test(lower)) {
    return {
      rawTranscript: cleaned,
      action: "harden_all",
      summary: "Armed circuit breakers, retry budgets, and load shedding across all services.",
    };
  }

  if (/\b(run drill|start drill|simulate|cascade|trigger drill|prove)\b/.test(lower)) {
    return {
      rawTranscript: cleaned,
      action: "run_drill",
      summary: "Launched 14-second deterministic cascade drill.",
    };
  }

  const target = findNodeMatch(lower, blueprint);

  if (/\b(breaker|circuit|isolate|shield|protect|arm)\b/.test(lower)) {
    const node = target ?? blueprint.nodes.find((n) => n.tier === "compute") ?? blueprint.nodes[0];
    return {
      rawTranscript: cleaned,
      action: "arm_breaker",
      targetNodeId: node.id,
      targetNodeName: node.name,
      summary: "Armed circuit breaker & retry budget on " + node.name + ".",
    };
  }

  if (/\b(latency|slow|delay|spike|lag|ms|second)\b/.test(lower)) {
    const msMatch = lower.match(/(\d{2,4})\s*(?:ms|millisecond)/);
    const secMatch = lower.match(/(\d(?:\.\d)?)\s*(?:s|sec|second)/);
    const latencyMs = msMatch
      ? Number.parseInt(msMatch[1], 10)
      : secMatch
        ? Math.round(Number.parseFloat(secMatch[1]) * 1000)
        : 1400;
    const node =
      target ??
      blueprint.nodes.find((n) => n.id === blueprint.recommendedFaultNodeId) ??
      blueprint.nodes[blueprint.nodes.length - 1];
    return {
      rawTranscript: cleaned,
      action: "latency",
      targetNodeId: node.id,
      targetNodeName: node.name,
      latencyMs,
      summary: "Injected +" + latencyMs + "ms latency spike on " + node.name + ".",
    };
  }

  if (/\b(saturat|overload|cpu|throttle|flood|stress)\b/.test(lower)) {
    const node =
      target ??
      blueprint.nodes.find((n) => n.id === blueprint.recommendedFaultNodeId) ??
      blueprint.nodes[blueprint.nodes.length - 1];
    return {
      rawTranscript: cleaned,
      action: "saturation",
      targetNodeId: node.id,
      targetNodeName: node.name,
      latencyMs: 1100,
      summary: "Injected queue saturation on " + node.name + ".",
    };
  }

  if (/\b(kill|sever|drop|crash|down|terminate|cut)\b/.test(lower)) {
    const node =
      target ??
      blueprint.nodes.find((n) => n.id === blueprint.recommendedFaultNodeId) ??
      blueprint.nodes[blueprint.nodes.length - 1];
    return {
      rawTranscript: cleaned,
      action: "sever",
      targetNodeId: node.id,
      targetNodeName: node.name,
      summary: "Severed " + node.name + " (100% failure injection).",
    };
  }

  return {
    rawTranscript: cleaned,
    action: "unknown",
    summary:
      'Unrecognized order. Try: "Kill Redis", "Inject 1200ms latency on Fraud", "Arm breaker on Checkout", or "Harden all".',
  };
}
