import { describe, expect, it } from "vitest";
import { PRODUCTION_BLUEPRINTS } from "../src/shared/blueprints";
import {
  DEFAULT_DEFENSE,
  HARDENED_DEFENSE,
  computeErrorBudgetImpact,
  computeRecommendedFixes,
  generateIncidentReport,
  runDeterministicDrill,
} from "../src/shared/physics";
import {
  SRE_SCENARIOS,
  buildScenarioFaultMap,
  resolveScenarioTargetNode,
} from "../src/shared/scenarios";
import type { NodeDefenseConfig } from "../src/shared/types";

describe("FAULTLINE SRE Product Engine", () => {
  it("computes p99 tail latency strictly above p95 under retry-storm saturation", () => {
    const bp = PRODUCTION_BLUEPRINTS[0];
    const { faults } = buildScenarioFaultMap(bp, SRE_SCENARIOS[0]);
    const defenses: Record<string, NodeDefenseConfig> = {};
    for (const n of bp.nodes) defenses[n.id] = { ...DEFAULT_DEFENSE };

    const drill = runDeterministicDrill({ blueprint: bp, faults, defenses, mode: "unguarded" });
    const finalTick = drill.ticks[drill.ticks.length - 1];
    expect(finalTick.criticalPathP99Ms).toBeGreaterThan(finalTick.criticalPathLatencyMs);
    expect(finalTick.criticalPathP99Ms).toBeGreaterThan(500);
  });

  it("computes exact 30-day SLO error budget and Google SRE burn rates", () => {
    const healthy = computeErrorBudgetImpact(99.99, 99.99);
    expect(healthy.monthlyBudgetMinutes).toBeCloseTo(4.32, 2);
    expect(healthy.status).toBe("within_budget");

    const outage = computeErrorBudgetImpact(99.99, 50.0);
    expect(outage.burnRateMultiplier).toBeGreaterThan(1000);
    expect(outage.status).toBe("exhausted");
    expect(outage.downtimePerHourSec).toBe(1800);
  });

  it("ranks counterfactual recommended fixes with real simulated availability gains", () => {
    const bp = PRODUCTION_BLUEPRINTS[0];
    const { faults } = buildScenarioFaultMap(bp, SRE_SCENARIOS[0]);
    const defenses: Record<string, NodeDefenseConfig> = {};
    for (const n of bp.nodes) defenses[n.id] = { ...DEFAULT_DEFENSE };

    const baseline = runDeterministicDrill({ blueprint: bp, faults, defenses, mode: "unguarded" });
    const fixes = computeRecommendedFixes({
      blueprint: bp,
      faults,
      currentDefenses: defenses,
      baselineDrill: baseline,
    });

    expect(fixes.length).toBeGreaterThanOrEqual(3);
    expect(fixes[0].availabilityGainPts).toBeGreaterThan(20);
    expect(fixes[0].projectedFinalAvailabilityPct).toBeGreaterThan(baseline.finalAvailabilityPct);
  });

  it("auto-generates SEV-1 postmortem on unguarded outage and RESOLVED when hardened", () => {
    const bp = PRODUCTION_BLUEPRINTS[0];
    const scenario = SRE_SCENARIOS[0];
    const { faults } = buildScenarioFaultMap(bp, scenario);

    const unguardedDefs: Record<string, NodeDefenseConfig> = {};
    const hardenedDefs: Record<string, NodeDefenseConfig> = {};
    for (const n of bp.nodes) {
      unguardedDefs[n.id] = { ...DEFAULT_DEFENSE };
      hardenedDefs[n.id] = { ...HARDENED_DEFENSE };
    }

    const badDrill = runDeterministicDrill({ blueprint: bp, faults, defenses: unguardedDefs, mode: "unguarded" });
    const badReport = generateIncidentReport({
      blueprint: bp,
      drill: badDrill,
      faults,
      defenses: unguardedDefs,
      scenarioName: scenario.name,
    });
    expect(badReport.severity).toBe("SEV-1");
    expect(badReport.recommendedFixes.length).toBeGreaterThan(0);

    const goodDrill = runDeterministicDrill({ blueprint: bp, faults, defenses: hardenedDefs, mode: "hardened" });
    const goodReport = generateIncidentReport({
      blueprint: bp,
      drill: goodDrill,
      faults,
      defenses: hardenedDefs,
      scenarioName: scenario.name,
    });
    expect(goodReport.severity).toBe("RESOLVED");
  });

  it("binds all 5 SRE scenarios cleanly across every production blueprint", () => {
    expect(SRE_SCENARIOS).toHaveLength(5);
    for (const bp of PRODUCTION_BLUEPRINTS) {
      for (const scenario of SRE_SCENARIOS) {
        const target = resolveScenarioTargetNode(bp, scenario);
        expect(bp.nodes.some((n) => n.id === target.id)).toBe(true);
        const { faults } = buildScenarioFaultMap(bp, scenario);
        expect(faults[target.id].kind).toBe(scenario.faultKind);
      }
    }
  });
});
