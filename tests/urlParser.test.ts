import { describe, expect, it } from "vitest";
import {
  extractTopologyFromMarkdown,
  validatePublicScrapeUrl,
} from "../src/shared/urlParser";

describe("Firecrawl URL SSRF guard & topology extractor", () => {
  it("blocks localhost, RFC1918 private IPs, AWS metadata, non-HTTP schemes, and embedded creds", () => {
    const blocked = [
      "http://localhost:3000/docs",
      "http://127.0.0.1/admin",
      "http://10.0.0.4/internal",
      "http://192.168.1.10/status",
      "http://172.16.5.2/api",
      "http://169.254.169.254/latest/meta-data/",
      "file:///etc/passwd",
      "https://user:pass@example.com/docs",
      "ftp://example.com/spec.yaml",
    ];
    for (const url of blocked) {
      const res = validatePublicScrapeUrl(url);
      expect(res.valid, `Expected SSRF guard to block ${url}`).toBe(false);
    }
  });

  it("accepts clean public HTTPS documentation URLs", () => {
    const res = validatePublicScrapeUrl("https://docs.stripe.com/payments/checkout#section");
    expect(res.valid).toBe(true);
    expect(res.normalizedUrl).toBe("https://docs.stripe.com/payments/checkout");
  });

  it("deterministically extracts services, edges, and claimed SLA from scraped architecture markdown", () => {
    const bp = extractTopologyFromMarkdown({
      sourceUrl: "https://docs.example.com/architecture",
      title: "Acme Cloud Payments",
      markdown:
        "Our platform uses Cloudflare CDN, an API Gateway, WorkOS OAuth, Checkout Microservice, Redis Cache, PostgreSQL, Kafka Queue, and Stripe Billing API with 99.95% uptime SLA.",
    });
    expect(bp.sourceKind).toBe("firecrawl");
    expect(bp.claimedSla).toBe(99.95);
    expect(bp.nodes.length).toBeGreaterThanOrEqual(6);
    expect(bp.edges.length).toBeGreaterThanOrEqual(5);
    expect(bp.nodes.some((n) => n.id === "redis-cache")).toBe(true);
    expect(bp.nodes.some((n) => n.id === "payments-ext")).toBe(true);
  });
});
