import type { ServiceEdge, ServiceNode, ServiceTier, TopologyBlueprint } from "./types";

export interface UrlValidationResult {
  valid: boolean;
  normalizedUrl?: string;
  reason?: string;
}

const PRIVATE_IPV4_REGEX =
  /^(127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.)/;

export function validatePublicScrapeUrl(rawUrl: string): UrlValidationResult {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, reason: "URL cannot be empty." };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, reason: "Invalid URL syntax. Include https://." };
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { valid: false, reason: "Blocked protocol '" + parsed.protocol + "'. Only http(s) allowed." };
  }
  if (parsed.username || parsed.password) {
    return { valid: false, reason: "Credentials inside URLs are blocked." };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "::1" ||
    host === "[::1]" ||
    host.startsWith("fe80:") ||
    host.startsWith("fc00:") ||
    host.startsWith("fd00:") ||
    PRIVATE_IPV4_REGEX.test(host)
  ) {
    return { valid: false, reason: "SSRF guard blocked private/local host '" + host + "'." };
  }

  if (!host.includes(".")) {
    return { valid: false, reason: "Hostname must be a public domain." };
  }

  parsed.hash = "";
  return { valid: true, normalizedUrl: parsed.toString() };
}

interface DetectedComponent {
  id: string;
  name: string;
  shortCode: string;
  tier: ServiceTier;
  keywords: RegExp;
  baseLatencyMs: number;
  maxCapacityRps: number;
  protocol: ServiceEdge["protocol"];
  fallbackAvailable?: boolean;
}

const KNOWN_PATTERNS: DetectedComponent[] = [
  { id: "edge-cdn", name: "Edge CDN / Proxy", shortCode: "EDGE", tier: "edge", keywords: /\b(cdn|cloudflare|cloudfront|fastly|nginx|envoy|ingress|edge)\b/i, baseLatencyMs: 12, maxCapacityRps: 5500, protocol: "HTTP/2" },
  { id: "api-gw", name: "API Gateway", shortCode: "API", tier: "edge", keywords: /\b(api\s*gateway|graphql|rest\s*api|endpoint|openapi|swagger|router)\b/i, baseLatencyMs: 20, maxCapacityRps: 4000, protocol: "HTTP/2" },
  { id: "auth-svc", name: "Auth / OAuth Service", shortCode: "AUTH", tier: "compute", keywords: /\b(auth|oauth|oidc|jwt|workos|clerk|sso|identity|session)\b/i, baseLatencyMs: 26, maxCapacityRps: 3200, protocol: "gRPC", fallbackAvailable: true },
  { id: "core-svc", name: "Core App Service", shortCode: "CORE", tier: "compute", keywords: /\b(checkout|order|service|backend|server|worker|convex|microservice|engine)\b/i, baseLatencyMs: 42, maxCapacityRps: 2600, protocol: "gRPC" },
  { id: "redis-cache", name: "Redis Cache", shortCode: "REDIS", tier: "data", keywords: /\b(redis|memcached|cache|upstash|valkey)\b/i, baseLatencyMs: 7, maxCapacityRps: 4200, protocol: "RESP", fallbackAvailable: true },
  { id: "primary-db", name: "Primary Database", shortCode: "DB", tier: "data", keywords: /\b(postgres|postgresql|mysql|mongodb|dynamodb|supabase|cockroach|database|sql|prisma)\b/i, baseLatencyMs: 22, maxCapacityRps: 2600, protocol: "TCP" },
  { id: "queue-bus", name: "Event Queue / Bus", shortCode: "QUEUE", tier: "queue", keywords: /\b(kafka|rabbitmq|sqs|pubsub|nats|celery|bullmq|queue|webhook|stream)\b/i, baseLatencyMs: 15, maxCapacityRps: 4800, protocol: "AMQP", fallbackAvailable: true },
  { id: "payments-ext", name: "Payment / Billing API", shortCode: "PAY", tier: "external", keywords: /\b(stripe|adyen|paypal|braintree|billing|payment|checkout)\b/i, baseLatencyMs: 135, maxCapacityRps: 1900, protocol: "HTTPS" },
  { id: "ai-ext", name: "LLM / AI Inference", shortCode: "AI", tier: "external", keywords: /\b(openai|anthropic|llm|inference|vector|pinecone|embedding|assemblyai|ml|model)\b/i, baseLatencyMs: 190, maxCapacityRps: 1600, protocol: "HTTPS", fallbackAvailable: true },
  { id: "search-idx", name: "Search / Analytics", shortCode: "SRCH", tier: "data", keywords: /\b(elasticsearch|opensearch|algolia|clickhouse|sentry|datadog|telemetry)\b/i, baseLatencyMs: 32, maxCapacityRps: 2800, protocol: "HTTP/2", fallbackAvailable: true },
];

export function extractTopologyFromMarkdown(params: {
  sourceUrl: string;
  markdown: string;
  title?: string;
}): TopologyBlueprint {
  const { sourceUrl, markdown, title } = params;
  const parsedUrl = new URL(sourceUrl);
  const hostLabel = parsedUrl.hostname.replace(/^www\./, "");

  const slaMatch = markdown.match(/\b(99\.\d{1,3})\s*%/);
  const claimedSla = slaMatch ? Number.parseFloat(slaMatch[1]) : 99.99;

  const matched = KNOWN_PATTERNS.filter((p) => p.keywords.test(markdown));

  const selected: DetectedComponent[] = [];
  const addUnique = (c: DetectedComponent) => {
    if (!selected.some((s) => s.id === c.id)) selected.push(c);
  };

  addUnique(KNOWN_PATTERNS[0]);
  addUnique(KNOWN_PATTERNS[1]);
  for (const m of matched) addUnique(m);
  if (selected.length < 5) {
    addUnique(KNOWN_PATTERNS[3]);
    addUnique(KNOWN_PATTERNS[4]);
    addUnique(KNOWN_PATTERNS[5]);
  }
  const finalComponents = selected.slice(0, 8);

  const tierX: Record<ServiceTier, number> = {
    edge: -4.4,
    compute: -0.6,
    data: 3.0,
    external: 3.6,
    queue: 5.2,
  };
  const tierCounts: Record<ServiceTier, number> = {
    edge: 0,
    compute: 0,
    data: 0,
    external: 0,
    queue: 0,
  };

  const nodes: ServiceNode[] = finalComponents.map((comp, idx) => {
    const slot = tierCounts[comp.tier]++;
    const zOffset = slot === 0 ? 0 : (slot % 2 === 1 ? -1 : 1) * Math.ceil(slot / 2) * 2.5;
    const xPos = comp.id === "edge-cdn" ? -5.6 : comp.id === "api-gw" ? -3.0 : tierX[comp.tier];
    return {
      id: comp.id,
      name: comp.name,
      shortCode: comp.shortCode,
      tier: comp.tier,
      position: [xPos, comp.tier === "compute" ? 0.6 : 0.35, zOffset],
      baseLatencyMs: comp.baseLatencyMs,
      baseRps: Math.round(comp.maxCapacityRps * 0.56),
      maxCapacityRps: comp.maxCapacityRps,
      timeoutMs: Math.max(800, comp.baseLatencyMs * 16),
      maxRetries: comp.tier === "edge" ? 2 : 3,
      claimedSla,
      isCriticalPath: idx < 3,
      description: "Extracted from " + hostLabel + " via Firecrawl architectural parser.",
    };
  });

  const edges: ServiceEdge[] = [];
  const hasNode = (id: string) => nodes.some((n) => n.id === id);
  const addEdge = (
    from: string,
    to: string,
    protocol: ServiceEdge["protocol"],
    sync: boolean,
    weight: number,
    fallbackAvailable?: boolean
  ) => {
    if (from === to || !hasNode(from) || !hasNode(to)) return;
    if (edges.some((e) => e.from === from && e.to === to)) return;
    edges.push({ id: "imp-" + (edges.length + 1), from, to, protocol, sync, weight, fallbackAvailable });
  };

  addEdge("edge-cdn", "api-gw", "HTTP/2", true, 1.0);
  const computeNodes = nodes.filter((n) => n.tier === "compute");
  const leafNodes = nodes.filter((n) => n.tier === "data" || n.tier === "external" || n.tier === "queue");

  if (computeNodes.length > 0) {
    for (const c of computeNodes) {
      addEdge("api-gw", c.id, "gRPC", true, 0.85);
    }
    const primaryCompute = computeNodes[0];
    for (const leaf of leafNodes) {
      const compMeta = finalComponents.find((f) => f.id === leaf.id);
      addEdge(
        primaryCompute.id,
        leaf.id,
        compMeta?.protocol ?? "TCP",
        leaf.tier !== "queue",
        leaf.tier === "queue" ? 0.8 : 0.88,
        compMeta?.fallbackAvailable
      );
    }
    if (computeNodes.length > 1 && leafNodes.length > 0) {
      addEdge(computeNodes[1].id, leafNodes[0].id, "RESP", true, 0.78, true);
    }
  } else {
    for (const leaf of leafNodes) {
      addEdge("api-gw", leaf.id, "TCP", leaf.tier !== "queue", 0.85, true);
    }
  }

  const faultTarget = leafNodes[0]?.id ?? nodes[nodes.length - 1].id;
  const cleanTitle = (title?.trim() || hostLabel).slice(0, 48);

  return {
    id: "imp-" + hostLabel.replace(/[^a-z0-9]/gi, "-"),
    slug: "imported-" + hostLabel.replace(/[^a-z0-9]/gi, "-").toLowerCase(),
    name: cleanTitle + " Mesh",
    headline: "Imported from " + hostLabel + " (claimed " + claimedSla + "% SLA). Test cascading failure live in 3D.",
    claimedSla,
    sourceUrl,
    sourceKind: "firecrawl",
    recommendedFaultNodeId: faultTarget,
    recommendedFaultKind: "latency",
    recommendedFaultLatencyMs: 1400,
    nodes,
    edges,
  };
}
