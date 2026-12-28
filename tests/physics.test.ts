import { describe, expect, it } from "vitest";
import { PRODUCTION_BLUEPRINTS, getBlueprintById } from "../src/shared/blueprints";
import {
  DEFAULT_DEFENSE,
  DEFAULT_FAULT,
  DRILL_TOTAL_TICKS,
  HARDENED_DEFENSE,
  buildResilienceCertificate,
  computeCanonicalReceiptHash,
  runDeterministicDrill,
} from "../src/shared/physics";
import type { NodeDefenseConfig, NodeFaultConfig } from "../src/shared/types";

describe("FAULTLINE deterministic cascade physics engine", () => {
  it("models healthy baseline at claimed SLA with zero retry storm", () => {
    const bp = getBlueprintById("bp-checkout-mesh");
    const faults: Record<string, NodeFaultConfig> = {};
    const defenses: Record<string, NodeDefenseConfig> = {};
    for (const n of bp.nodes) {
      faults[n.id] = { ...DEFAULT_FAULT };
      defenses[n.id] = { ...DEFAULT_DEFENSE };
    }
    const res = runDeterministicDrill({ blueprint: bp, faults, defenses, mode: "unguarded" });
    expect(res.ticks).toHaveLength(DRILL_TOTAL_TICKS + 1);
    expect(res.finalAvailabilityPct).toBeGreaterThanOrEqual(99.0);
    expect(res.peakRetryAmplification).toBeLessThanOrEqual(1.05);
    expect(res.blastRadiusCount).toBe(0);
  });

  it("amplifies retries and collapses checkout SLA when Redis stalls without circuit breakers", () => {
    const bp = getBlueprintById("bp-checkout-mesh");
    const faults: Record<string, NodeFaultConfig> = {
      "redis-session": { kind: "latency", addedLatencyMs: 1450, errorRate: 0.35 },
    };
    const defenses: Record<string, NodeDefenseConfig> = {};
    for (const n of bp.nodes) defenses[n.id] = { ...DEFAULT_DEFENSE };

    const res = runDeterministicDrill({ blueprint: bp, faults, defenses, mode: "unguarded" });
    expect(res.peakRetryAmplification).toBeGreaterThan(1.5);
    expect(res.finalAvailabilityPct).toBeLessThan(80);
    expect(res.blastRadiusCount).toBeGreaterThanOrEqual(3);
    expect(res.breadcrumbs.some((b) => b.category === "fault.injected")).toBe(true);
    expect(res.breadcrumbs.some((b) => b.category === "sla.breached")).toBe(true);
  });

  it("contains cascading blast radius and preserves high SLA when circuit breakers & retry budgets are armed", () => {
    const bp = getBlueprintById("bp-checkout-mesh");
    const faults: Record<string, NodeFaultConfig> = {
      "redis-session": { kind: "sever", addedLatencyMs: 1800, errorRate: 0.98 },
    };
    const { unguarded, hardened, certificate } = buildResilienceCertificate({
      blueprint: bp,
      faults,
      certId: "FL-TEST-001",
    });

    expect(unguarded.finalAvailabilityPct).toBeLessThan(65);
    expect(hardened.finalAvailabilityPct).toBeGreaterThan(95);
    expect(hardened.trippedBreakers.length).toBeGreaterThan(0);
    expect(certificate.slaImprovementPts).toBeGreaterThan(30);
    expect(certificate.downtimeSavedPerHourSec).toBeGreaterThan(1000);
    expect(certificate.verificationHash).toHaveLength(48);
  });

  it("produces deterministic proof hashes and valid drills across all 4 production blueprints", () => {
    const h1 = computeCanonicalReceiptHash("faultline-deterministic-check");
    const h2 = computeCanonicalReceiptHash("faultline-deterministic-check");
    expect(h1).toBe(h2);

    for (const bp of PRODUCTION_BLUEPRINTS) {
      const { unguarded, hardened } = buildResilienceCertificate({
        blueprint: bp,
        faults: {},
      });
      expect(hardened.finalAvailabilityPct).toBeGreaterThan(unguarded.finalAvailabilityPct);
    }
  });
});
