import { describe, expect, it } from "vitest";
import { getBlueprintById } from "../src/shared/blueprints";
import { parseIncidentCommand } from "../src/shared/commandParser";

describe("AssemblyAI Voice Incident Commander parser", () => {
  const checkout = getBlueprintById("bp-checkout-mesh");

  it("parses node sever commands", () => {
    const cmd = parseIncidentCommand("Kill Redis cache now", checkout);
    expect(cmd.action).toBe("sever");
    expect(cmd.targetNodeId).toBe("redis-session");
  });

  it("parses latency spikes with milliseconds or seconds", () => {
    const cmdMs = parseIncidentCommand("Inject 1200ms latency on Fraud ML", checkout);
    expect(cmdMs.action).toBe("latency");
    expect(cmdMs.targetNodeId).toBe("fraud-ml");
    expect(cmdMs.latencyMs).toBe(1200);

    const cmdSec = parseIncidentCommand("Slow down Stripe by 1.5s", checkout);
    expect(cmdSec.action).toBe("latency");
    expect(cmdSec.targetNodeId).toBe("stripe-api");
    expect(cmdSec.latencyMs).toBe(1500);
  });

  it("parses circuit breaker, harden all, drill, and reset commands", () => {
    expect(parseIncidentCommand("Arm circuit breaker on Checkout", checkout)).toMatchObject({
      action: "arm_breaker",
      targetNodeId: "checkout-core",
    });
    expect(parseIncidentCommand("Harden all services", checkout).action).toBe("harden_all");
    expect(parseIncidentCommand("Run cascade drill", checkout).action).toBe("run_drill");
    expect(parseIncidentCommand("Reset topology", checkout).action).toBe("reset");
  });
});
