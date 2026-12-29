export type ServiceTier = "edge" | "compute" | "data" | "external" | "queue";

export type FaultKind = "none" | "sever" | "latency" | "saturation";

export type NodeStatus = "healthy" | "degraded" | "critical" | "isolated";

export type BreakerState = "CLOSED" | "OPEN" | "HALF_OPEN";

export type AppView = "sim" | "map" | "scenarios" | "report" | "history";

export interface ServiceNode {
  id: string;
  name: string;
  shortCode: string;
  tier: ServiceTier;
  position: [number, number, number];
  baseLatencyMs: number;
  baseRps: number;
  maxCapacityRps: number;
  timeoutMs: number;
  maxRetries: number;
  claimedSla: number;
  isCriticalPath?: boolean;
  description: string;
}

export interface ServiceEdge {
  id: string;
  from: string;
  to: string;
  protocol: "HTTP/2" | "gRPC" | "TCP" | "RESP" | "AMQP" | "HTTPS";
  sync: boolean;
  weight: number; // fraction of upstream requests calling this dependency (0.1 - 1.0)
  fallbackAvailable?: boolean;
}

export interface TopologyBlueprint {
  id: string;
  slug: string;
  name: string;
  headline: string;
  claimedSla: number;
  sourceUrl?: string;
  sourceKind: "blueprint" | "firecrawl";
  recommendedFaultNodeId: string;
  recommendedFaultKind: FaultKind;
  recommendedFaultLatencyMs: number;
  nodes: ServiceNode[];
  edges: ServiceEdge[];
}

export interface NodeFaultConfig {
  kind: FaultKind;
  addedLatencyMs: number;
  errorRate: number; // 0.0 to 1.0
}

export interface NodeDefenseConfig {
  circuitBreaker: boolean;
  retryBudgetCap: boolean; // caps retry amplification to 1.15x instead of unbounded exponential storm
  loadShedding: boolean; // sheds excess load gracefully to preserve core critical path
}

export interface NodeTelemetry {
  nodeId: string;
  status: NodeStatus;
  breakerState: BreakerState;
  effectiveRps: number;
  queueUtilization: number; // 0.0 to 2.5+
  p95LatencyMs: number;
  p99LatencyMs: number;
  errorRate: number; // 0.0 to 1.0
  availabilityPct: number; // 0 to 100
  retryAmplification: number; // 1.0+
}

export interface EdgeTelemetry {
  edgeId: string;
  from: string;
  to: string;
  trafficRps: number;
  retryStormIntensity: number; // 0 to 1
  state: "healthy" | "pressured" | "storm" | "isolated";
}

export interface TickSnapshot {
  tick: number; // 0..14 (seconds)
  systemAvailabilityPct: number;
  criticalPathLatencyMs: number;
  criticalPathP99Ms: number;
  peakRetryAmplification: number;
  blastRadiusNodes: string[];
  trippedBreakers: string[];
  nodes: Record<string, NodeTelemetry>;
  edges: Record<string, EdgeTelemetry>;
}

export interface DrillBreadcrumb {
  tick: number;
  category: "fault.injected" | "retry.storm" | "breaker.tripped" | "sla.breached" | "drill.complete";
  level: "info" | "warning" | "error";
  nodeId?: string;
  message: string;
  data?: Record<string, string | number | boolean>;
}

export interface DrillResult {
  drillId: string;
  blueprintId: string;
  mode: "unguarded" | "hardened" | "custom";
  originNodeId: string;
  claimedSlaPct: number;
  minAvailabilityPct: number;
  finalAvailabilityPct: number;
  avgAvailabilityPct: number;
  peakRetryAmplification: number;
  maxCascadeDepth: number;
  timeToCollapseSec: number | null;
  blastRadiusCount: number;
  trippedBreakers: string[];
  ticks: TickSnapshot[];
  breadcrumbs: DrillBreadcrumb[];
}

export interface ResilienceCertificate {
  certId: string;
  createdAt: number;
  topologyName: string;
  originNodeName: string;
  claimedSlaPct: number;
  unguardedFinalSlaPct: number;
  unguardedMinSlaPct: number;
  unguardedPeakRetry: number;
  unguardedTimeToCollapseSec: number | null;
  hardenedFinalSlaPct: number;
  hardenedMinSlaPct: number;
  hardenedPeakRetry: number;
  slaImprovementPts: number;
  downtimeSavedPerHourSec: number;
  verificationHash: string;
}

export interface ErrorBudgetImpact {
  claimedSlaPct: number;
  allowedErrorRatePct: number;
  monthlyBudgetMinutes: number;
  actualErrorRatePct: number;
  burnRateMultiplier: number;
  minutesToExhaustBudget: number | null;
  downtimePerHourSec: number;
  status: "within_budget" | "fast_burn" | "exhausted";
}

export interface ScenarioDefinition {
  id: string;
  name: string;
  shortName: string;
  category: "cache" | "region" | "deploy" | "dns" | "third_party";
  severity: "SEV-1" | "SEV-2";
  summary: string;
  realWorldRef: string;
  faultKind: FaultKind;
  addedLatencyMs: number;
  errorRate: number;
  preferredTiers: ServiceTier[];
  nameHints: string[];
}

export interface RecommendedFix {
  id: string;
  title: string;
  rationale: string;
  targetScope: string;
  projectedFinalAvailabilityPct: number;
  availabilityGainPts: number;
  projectedP95Ms: number;
  p95ReductionMs: number;
  projectedP99Ms: number;
  projectedPeakRetry: number;
  defensePatch: Record<string, NodeDefenseConfig>;
}

export interface IncidentReportData {
  reportId: string;
  generatedAt: number;
  topologyName: string;
  scenarioName: string;
  severity: "SEV-1" | "SEV-2" | "RESOLVED";
  executiveSummary: string;
  rootCause: string;
  originNodeId: string;
  originNodeName: string;
  drill: DrillResult;
  errorBudget: ErrorBudgetImpact;
  recommendedFixes: RecommendedFix[];
  certificate: ResilienceCertificate;
  unguardedTicks: TickSnapshot[];
  hardenedTicks: TickSnapshot[];
  sentryTraceId?: string;
}

export interface DrillHistoryEntry {
  id: string;
  createdAt: number;
  topologyId: string;
  topologyName: string;
  scenarioId: string;
  scenarioName: string;
  mode: "unguarded" | "hardened" | "custom";
  originNodeId: string;
  originNodeName: string;
  claimedSlaPct: number;
  minAvailabilityPct: number;
  finalAvailabilityPct: number;
  peakP95Ms: number;
  peakP99Ms: number;
  peakRetryAmplification: number;
  blastRadiusCount: number;
  totalNodes: number;
  persistedToConvex: boolean;
  sentryTraceId?: string;
  report: IncidentReportData;
}

export interface ParsedVoiceCommand {
  rawTranscript: string;
  action: "sever" | "latency" | "saturation" | "arm_breaker" | "harden_all" | "run_drill" | "reset" | "unknown";
  targetNodeId?: string;
  targetNodeName?: string;
  latencyMs?: number;
  summary: string;
}
