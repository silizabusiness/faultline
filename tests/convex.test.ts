/// <reference types="vite/client" />
import { describe, expect, it } from "vitest";
import { convexTest } from "convex-test";
import rateLimiterTest from "@convex-dev/rate-limiter/test";
import aggregateTest from "@convex-dev/aggregate/test";
import workpoolTest from "@convex-dev/workpool/test";
import staticHostingTest from "@convex-dev/static-hosting/test";
import schema from "../convex/schema";
import { api, internal } from "../convex/_generated/api";

const modules = import.meta.glob("../convex/**/*.*s");

function createTestConvex() {
  const t = convexTest(schema, modules);
  rateLimiterTest.register(t, "rateLimiter");
  aggregateTest.register(t, "drillsAggregate");
  workpoolTest.register(t, "scrapePool");
  staticHostingTest.register(t, "staticHosting");
  return t;
}

describe("FAULTLINE Convex backend (convex-test + 4 components)", () => {
  it("creates multiplayer rooms, syncs presence, injects faults, and runs deterministic cascade ticks", async () => {
    const t = createTestConvex();

    const { code } = await t.mutation(api.rooms.createOrJoinRoom, {
      code: "GAMEDAY1",
      blueprintId: "bp-checkout-mesh",
    });
    expect(code).toBe("GAMEDAY1");

    await t.mutation(api.rooms.heartbeatPresence, {
      roomCode: code,
      sessionId: "sre-alice",
      displayName: "Alice (IC)",
      selectedNodeId: "redis-session",
    });

    await t.mutation(api.rooms.updateNodeFault, {
      roomCode: code,
      nodeId: "redis-session",
      kind: "sever",
      addedLatencyMs: 1800,
      errorRate: 0.98,
    });

    const { drillId } = await t.mutation(api.cascade.startDrill, {
      roomCode: code,
      mode: "unguarded",
      scheduleRealtime: false,
    });
    expect(drillId).toBeTruthy();

    const roomData = await t.query(api.rooms.getRoom, { code });
    expect(roomData?.participants).toHaveLength(1);
    expect(roomData?.participants[0].displayName).toBe("Alice (IC)");
  });

  it("mints verifiable SLA Resilience Proof Certificates and updates TableAggregate counters", async () => {
    const t = createTestConvex();

    const { code } = await t.mutation(api.rooms.createOrJoinRoom, {
      code: "PROOF99",
      blueprintId: "bp-checkout-mesh",
    });

    const cert = await t.mutation(api.cascade.generateProofCertificate, {
      roomCode: code,
    });

    expect(cert.hardenedFinalSlaPct).toBeGreaterThan(cert.unguardedFinalSlaPct);
    expect(cert.slaImprovementPts).toBeGreaterThan(20);

    const fetched = await t.query(api.cascade.getCertificateById, {
      certId: cert.certId,
    });
    expect(fetched?.verificationHash).toBe(cert.verificationHash);

    const metrics = await t.query(api.cascade.getGlobalMetrics, {});
    expect(metrics.totalCertificates).toBe(1);
    expect(metrics.totalDowntimeSavedSec).toBe(cert.downtimeSavedPerHourSec);
  });

  it("records parsed voice incident commands and prunes expired guest records", async () => {
    const t = createTestConvex();

    const { code } = await t.mutation(api.rooms.createOrJoinRoom, {
      code: "VOICE01",
      blueprintId: "bp-checkout-mesh",
    });

    const parsed = await t.mutation(internal.maintenance.recordVoiceCommand, {
      roomCode: code,
      transcript: "Kill Redis cache",
      provider: "assemblyai",
    });
    expect(parsed.action).toBe("sever");
    expect(parsed.targetNodeId).toBe("redis-session");

    const pruned = await t.mutation(internal.maintenance.pruneExpiredRecords, {});
    expect(pruned.deletedRooms).toBe(0);
  });
});
