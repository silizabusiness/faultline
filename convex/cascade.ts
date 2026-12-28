import { internalMutation, mutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import {
  DRILL_TOTAL_TICKS,
  buildResilienceCertificate,
  computeCascadeTick,
} from "../src/shared/physics";
import type {
  NodeDefenseConfig,
  NodeFaultConfig,
  TickSnapshot,
  TopologyBlueprint,
} from "../src/shared/types";
import { drillsAggregate, rateLimiter } from "./components";

export const startDrill = mutation({
  args: {
    roomCode: v.string(),
    mode: v.optional(v.union(v.literal("unguarded"), v.literal("hardened"), v.literal("custom"))),
    scheduleRealtime: v.optional(v.boolean()),
  },
  handler: async (ctx, { roomCode, mode = "custom", scheduleRealtime = true }) => {
    const code = roomCode.toUpperCase();
    await rateLimiter.limit(ctx, "startDrill", { key: code, throws: true });

    const room = await ctx.db
      .query("rooms")
      .withIndex("by_code", (q) => q.eq("code", code))
      .first();
    if (!room) throw new Error("Room not found");

    const blueprint = JSON.parse(room.blueprintJson) as TopologyBlueprint;
    const faults = JSON.parse(room.faultsJson) as Record<string, NodeFaultConfig>;
    const defenses = JSON.parse(room.defensesJson) as Record<string, NodeDefenseConfig>;

    // Ensure at least the blueprint's recommended fault is active so 1-click drills always cascade!
    const hasFault = Object.values(faults).some((f) => f.kind !== "none");
    if (!hasFault) {
      faults[blueprint.recommendedFaultNodeId] = {
        kind: blueprint.recommendedFaultKind,
        addedLatencyMs: blueprint.recommendedFaultLatencyMs,
        errorRate: blueprint.recommendedFaultKind === "sever" ? 0.98 : 0.28,
      };
    }

    const originNodeId =
      Object.entries(faults).find(([, f]) => f.kind !== "none")?.[0] ??
      blueprint.recommendedFaultNodeId;

    const { snapshot: tick0 } = computeCascadeTick({
      blueprint,
      tick: 0,
      faults,
      defenses,
    });

    const drillId = await ctx.db.insert("drills", {
      roomCode: code,
      blueprintId: blueprint.id,
      mode,
      originNodeId,
      claimedSlaPct: blueprint.claimedSla,
      finalAvailabilityPct: tick0.systemAvailabilityPct,
      minAvailabilityPct: tick0.systemAvailabilityPct,
      peakRetryAmplification: 1.0,
      blastRadiusCount: 0,
      status: "running",
      currentTick: 0,
      ticksJson: JSON.stringify([tick0]),
      startedAt: Date.now(),
    });

    await ctx.db.patch(room._id, {
      faultsJson: JSON.stringify(faults),
      activeDrillId: drillId,
      currentTick: 0,
      lastSnapshotJson: JSON.stringify(tick0),
      status: "running",
    });

    if (scheduleRealtime) {
      await ctx.scheduler.runAfter(250, internal.cascade.stepDrillTick, {
        drillId,
        roomId: room._id,
        nextTick: 1,
      });
    }

    return { drillId };
  },
});

export const stepDrillTick = internalMutation({
  args: {
    drillId: v.id("drills"),
    roomId: v.id("rooms"),
    nextTick: v.number(),
  },
  handler: async (ctx, { drillId, roomId, nextTick }) => {
    const drill = await ctx.db.get(drillId);
    const room = await ctx.db.get(roomId);
    if (!drill || !room || drill.status !== "running") return;

    const blueprint = JSON.parse(room.blueprintJson) as TopologyBlueprint;
    const faults = JSON.parse(room.faultsJson) as Record<string, NodeFaultConfig>;
    const defenses = JSON.parse(room.defensesJson) as Record<string, NodeDefenseConfig>;
    const ticks = JSON.parse(drill.ticksJson) as TickSnapshot[];
    const prevSnapshot = ticks[ticks.length - 1];

    const { snapshot, events } = computeCascadeTick({
      blueprint,
      tick: nextTick,
      faults,
      defenses,
      prevSnapshot,
    });

    ticks.push(snapshot);

    for (const ev of events) {
      await ctx.db.insert("drillEvents", {
        drillId,
        roomCode: room.code,
        tick: ev.tick,
        category: ev.category,
        level: ev.level,
        nodeId: ev.nodeId,
        message: ev.message,
        createdAt: Date.now(),
      });
    }

    const activeTicks = ticks.slice(1);
    const minAvail = Math.min(...activeTicks.map((t) => t.systemAvailabilityPct));
    const peakRetry = Math.max(...activeTicks.map((t) => t.peakRetryAmplification));
    const isDone = nextTick >= DRILL_TOTAL_TICKS;

    await ctx.db.patch(drillId, {
      currentTick: nextTick,
      ticksJson: JSON.stringify(ticks),
      finalAvailabilityPct: snapshot.systemAvailabilityPct,
      minAvailabilityPct: minAvail,
      peakRetryAmplification: peakRetry,
      blastRadiusCount: snapshot.blastRadiusNodes.length,
      status: isDone ? "completed" : "running",
      completedAt: isDone ? Date.now() : undefined,
    });

    await ctx.db.patch(roomId, {
      currentTick: nextTick,
      lastSnapshotJson: JSON.stringify(snapshot),
      status: isDone ? "completed" : "running",
    });

    if (!isDone) {
      await ctx.scheduler.runAfter(450, internal.cascade.stepDrillTick, {
        drillId,
        roomId,
        nextTick: nextTick + 1,
      });
    }
  },
});

export const generateProofCertificate = mutation({
  args: { roomCode: v.string() },
  handler: async (ctx, { roomCode }) => {
    const code = roomCode.toUpperCase();
    const room = await ctx.db
      .query("rooms")
      .withIndex("by_code", (q) => q.eq("code", code))
      .first();
    if (!room) throw new Error("Room not found");

    const blueprint = JSON.parse(room.blueprintJson) as TopologyBlueprint;
    const faults = JSON.parse(room.faultsJson) as Record<string, NodeFaultConfig>;

    const { certificate, unguarded, hardened } = buildResilienceCertificate({
      blueprint,
      faults,
    });

    const fullPayload = JSON.stringify({
      certificate,
      unguardedSummary: {
        finalAvailabilityPct: unguarded.finalAvailabilityPct,
        minAvailabilityPct: unguarded.minAvailabilityPct,
        peakRetryAmplification: unguarded.peakRetryAmplification,
        timeToCollapseSec: unguarded.timeToCollapseSec,
      },
      hardenedSummary: {
        finalAvailabilityPct: hardened.finalAvailabilityPct,
        minAvailabilityPct: hardened.minAvailabilityPct,
        peakRetryAmplification: hardened.peakRetryAmplification,
      },
    });

    const docId = await ctx.db.insert("certificates", {
      certId: certificate.certId,
      roomCode: code,
      topologyName: certificate.topologyName,
      originNodeName: certificate.originNodeName,
      claimedSlaPct: certificate.claimedSlaPct,
      unguardedFinalSlaPct: certificate.unguardedFinalSlaPct,
      hardenedFinalSlaPct: certificate.hardenedFinalSlaPct,
      slaImprovementPts: certificate.slaImprovementPts,
      downtimeSavedPerHourSec: certificate.downtimeSavedPerHourSec,
      verificationHash: certificate.verificationHash,
      payloadJson: fullPayload,
      createdAt: certificate.createdAt,
    });

    const inserted = await ctx.db.get(docId);
    if (inserted) {
      await drillsAggregate.insert(ctx, inserted);
    }

    return certificate;
  },
});

export const getGlobalMetrics = query({
  args: {},
  handler: async (ctx) => {
    const totalCertificates = await drillsAggregate.count(ctx);
    const totalDowntimeSavedSec = await drillsAggregate.sum(ctx);
    return {
      totalCertificates,
      totalDowntimeSavedSec,
    };
  },
});

export const getCertificateById = query({
  args: { certId: v.string() },
  handler: async (ctx, { certId }) => {
    return await ctx.db
      .query("certificates")
      .withIndex("by_certId", (q) => q.eq("certId", certId))
      .first();
  },
});
