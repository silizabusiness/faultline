import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { PRODUCTION_BLUEPRINTS } from "../src/shared/blueprints";
import {
  DEFAULT_DEFENSE,
  DEFAULT_FAULT,
  HARDENED_DEFENSE,
  computeCascadeTick,
} from "../src/shared/physics";
import type { NodeDefenseConfig, NodeFaultConfig, TopologyBlueprint } from "../src/shared/types";

const ROOM_TTL_MS = 1000 * 60 * 60 * 24; // 24h guest rooms

function makeRoomCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export const getRoom = query({
  args: { code: v.string() },
  handler: async (ctx, { code }) => {
    const room = await ctx.db
      .query("rooms")
      .withIndex("by_code", (q) => q.eq("code", code.toUpperCase()))
      .first();
    if (!room) return null;

    const cutoff = Date.now() - 45_000;
    const participants = (
      await ctx.db
        .query("roomParticipants")
        .withIndex("by_room", (q) => q.eq("roomCode", room.code))
        .collect()
    ).filter((p) => p.lastSeenAt >= cutoff);

    const recentVoice = await ctx.db
      .query("voiceCommands")
      .withIndex("by_room", (q) => q.eq("roomCode", room.code))
      .order("desc")
      .take(6);

    const latestCertificate = await ctx.db
      .query("certificates")
      .withIndex("by_room", (q) => q.eq("roomCode", room.code))
      .order("desc")
      .first();

    return {
      room,
      participants,
      recentVoice,
      latestCertificate,
    };
  },
});

export const createOrJoinRoom = mutation({
  args: {
    code: v.optional(v.string()),
    blueprintId: v.optional(v.string()),
  },
  handler: async (ctx, { code, blueprintId }) => {
    const normalized = code?.trim().toUpperCase();
    if (normalized) {
      const existing = await ctx.db
        .query("rooms")
        .withIndex("by_code", (q) => q.eq("code", normalized))
        .first();
      if (existing) {
        return { code: existing.code, roomId: existing._id };
      }
    }

    const blueprint =
      PRODUCTION_BLUEPRINTS.find((b) => b.id === blueprintId || b.slug === blueprintId) ??
      PRODUCTION_BLUEPRINTS[0];

    const initialFaults: Record<string, NodeFaultConfig> = {};
    const initialDefenses: Record<string, NodeDefenseConfig> = {};
    for (const n of blueprint.nodes) {
      initialFaults[n.id] = { ...DEFAULT_FAULT };
      initialDefenses[n.id] = { ...DEFAULT_DEFENSE };
    }

    const baseline = computeCascadeTick({
      blueprint,
      tick: 0,
      faults: initialFaults,
      defenses: initialDefenses,
    });

    const newCode = normalized || makeRoomCode();
    const now = Date.now();
    const roomId = await ctx.db.insert("rooms", {
      code: newCode,
      blueprintJson: JSON.stringify(blueprint),
      faultsJson: JSON.stringify(initialFaults),
      defensesJson: JSON.stringify(initialDefenses),
      currentTick: 0,
      lastSnapshotJson: JSON.stringify(baseline.snapshot),
      status: "idle",
      createdAt: now,
      expiresAt: now + ROOM_TTL_MS,
    });

    return { code: newCode, roomId };
  },
});

export const heartbeatPresence = mutation({
  args: {
    roomCode: v.string(),
    sessionId: v.string(),
    displayName: v.string(),
    selectedNodeId: v.optional(v.string()),
  },
  handler: async (ctx, { roomCode, sessionId, displayName, selectedNodeId }) => {
    const code = roomCode.toUpperCase();
    const existing = await ctx.db
      .query("roomParticipants")
      .withIndex("by_room_session", (q) => q.eq("roomCode", code).eq("sessionId", sessionId))
      .first();

    const now = Date.now();
    if (existing) {
      await ctx.db.patch(existing._id, {
        displayName,
        selectedNodeId,
        lastSeenAt: now,
      });
    } else {
      await ctx.db.insert("roomParticipants", {
        roomCode: code,
        sessionId,
        displayName,
        role: "SRE Commander",
        selectedNodeId,
        lastSeenAt: now,
      });
    }
  },
});

export const setRoomBlueprint = mutation({
  args: {
    roomCode: v.string(),
    blueprintJson: v.string(),
  },
  handler: async (ctx, { roomCode, blueprintJson }) => {
    const room = await ctx.db
      .query("rooms")
      .withIndex("by_code", (q) => q.eq("code", roomCode.toUpperCase()))
      .first();
    if (!room) throw new Error("Room not found");

    const blueprint = JSON.parse(blueprintJson) as TopologyBlueprint;
    const faults: Record<string, NodeFaultConfig> = {};
    const defenses: Record<string, NodeDefenseConfig> = {};
    for (const n of blueprint.nodes) {
      faults[n.id] = { ...DEFAULT_FAULT };
      defenses[n.id] = { ...DEFAULT_DEFENSE };
    }
    const baseline = computeCascadeTick({ blueprint, tick: 0, faults, defenses });

    await ctx.db.patch(room._id, {
      blueprintJson,
      faultsJson: JSON.stringify(faults),
      defensesJson: JSON.stringify(defenses),
      currentTick: 0,
      lastSnapshotJson: JSON.stringify(baseline.snapshot),
      status: "idle",
      activeDrillId: undefined,
    });
  },
});

export const updateNodeFault = mutation({
  args: {
    roomCode: v.string(),
    nodeId: v.string(),
    kind: v.union(v.literal("none"), v.literal("sever"), v.literal("latency"), v.literal("saturation")),
    addedLatencyMs: v.number(),
    errorRate: v.number(),
  },
  handler: async (ctx, { roomCode, nodeId, kind, addedLatencyMs, errorRate }) => {
    const room = await ctx.db
      .query("rooms")
      .withIndex("by_code", (q) => q.eq("code", roomCode.toUpperCase()))
      .first();
    if (!room) throw new Error("Room not found");

    const faults = JSON.parse(room.faultsJson) as Record<string, NodeFaultConfig>;
    faults[nodeId] = { kind, addedLatencyMs, errorRate };
    const blueprint = JSON.parse(room.blueprintJson) as TopologyBlueprint;
    const defenses = JSON.parse(room.defensesJson) as Record<string, NodeDefenseConfig>;
    const previewTick = kind === "none" ? 0 : Math.max(room.currentTick, 4);
    const { snapshot } = computeCascadeTick({ blueprint, tick: previewTick, faults, defenses });

    await ctx.db.patch(room._id, {
      faultsJson: JSON.stringify(faults),
      lastSnapshotJson: JSON.stringify(snapshot),
    });
  },
});

export const updateNodeDefense = mutation({
  args: {
    roomCode: v.string(),
    nodeId: v.string(),
    circuitBreaker: v.boolean(),
    retryBudgetCap: v.boolean(),
    loadShedding: v.boolean(),
  },
  handler: async (ctx, { roomCode, nodeId, circuitBreaker, retryBudgetCap, loadShedding }) => {
    const room = await ctx.db
      .query("rooms")
      .withIndex("by_code", (q) => q.eq("code", roomCode.toUpperCase()))
      .first();
    if (!room) throw new Error("Room not found");

    const defenses = JSON.parse(room.defensesJson) as Record<string, NodeDefenseConfig>;
    defenses[nodeId] = { circuitBreaker, retryBudgetCap, loadShedding };
    const blueprint = JSON.parse(room.blueprintJson) as TopologyBlueprint;
    const faults = JSON.parse(room.faultsJson) as Record<string, NodeFaultConfig>;
    const { snapshot } = computeCascadeTick({
      blueprint,
      tick: Math.max(room.currentTick, 1),
      faults,
      defenses,
    });

    await ctx.db.patch(room._id, {
      defensesJson: JSON.stringify(defenses),
      lastSnapshotJson: JSON.stringify(snapshot),
    });
  },
});

export const hardenAllNodes = mutation({
  args: { roomCode: v.string(), enabled: v.boolean() },
  handler: async (ctx, { roomCode, enabled }) => {
    const room = await ctx.db
      .query("rooms")
      .withIndex("by_code", (q) => q.eq("code", roomCode.toUpperCase()))
      .first();
    if (!room) throw new Error("Room not found");

    const blueprint = JSON.parse(room.blueprintJson) as TopologyBlueprint;
    const defenses: Record<string, NodeDefenseConfig> = {};
    for (const n of blueprint.nodes) {
      defenses[n.id] = enabled ? { ...HARDENED_DEFENSE } : { ...DEFAULT_DEFENSE };
    }
    const faults = JSON.parse(room.faultsJson) as Record<string, NodeFaultConfig>;
    const { snapshot } = computeCascadeTick({
      blueprint,
      tick: Math.max(room.currentTick, 1),
      faults,
      defenses,
    });

    await ctx.db.patch(room._id, {
      defensesJson: JSON.stringify(defenses),
      lastSnapshotJson: JSON.stringify(snapshot),
    });
  },
});

export const saveOrgTopology = mutation({
  args: {
    blueprintJson: v.string(),
  },
  handler: async (ctx, { blueprintJson }) => {
    const identity = await ctx.auth.getUserIdentity();
    const blueprint = JSON.parse(blueprintJson) as TopologyBlueprint;
    const id = await ctx.db.insert("topologies", {
      slug: blueprint.slug,
      name: blueprint.name,
      headline: blueprint.headline,
      claimedSla: blueprint.claimedSla,
      sourceUrl: blueprint.sourceUrl,
      sourceKind: blueprint.sourceKind,
      ownerId: identity?.subject,
      orgId: (identity?.org_id as string | undefined) ?? undefined,
      blueprintJson,
      createdAt: Date.now(),
    });
    return id;
  },
});

export const searchSavedTopologies = query({
  args: { queryText: v.string() },
  handler: async (ctx, { queryText }) => {
    if (!queryText.trim()) {
      return await ctx.db.query("topologies").order("desc").take(12);
    }
    return await ctx.db
      .query("topologies")
      .withSearchIndex("search_topologies", (q) => q.search("name", queryText))
      .take(12);
  },
});
