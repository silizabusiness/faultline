import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  topologies: defineTable({
    slug: v.string(),
    name: v.string(),
    headline: v.string(),
    claimedSla: v.number(),
    sourceUrl: v.optional(v.string()),
    sourceKind: v.union(v.literal("blueprint"), v.literal("firecrawl")),
    ownerId: v.optional(v.string()),
    orgId: v.optional(v.string()),
    blueprintJson: v.string(),
    createdAt: v.number(),
  })
    .index("by_slug", ["slug"])
    .index("by_owner", ["ownerId"])
    .searchIndex("search_topologies", {
      searchField: "name",
      filterFields: ["sourceKind", "ownerId"],
    }),

  rooms: defineTable({
    code: v.string(),
    blueprintJson: v.string(),
    faultsJson: v.string(),
    defensesJson: v.string(),
    activeDrillId: v.optional(v.id("drills")),
    currentTick: v.number(),
    lastSnapshotJson: v.optional(v.string()),
    status: v.union(v.literal("idle"), v.literal("running"), v.literal("completed")),
    createdAt: v.number(),
    expiresAt: v.number(),
  })
    .index("by_code", ["code"])
    .index("by_expires", ["expiresAt"]),

  roomParticipants: defineTable({
    roomCode: v.string(),
    sessionId: v.string(),
    displayName: v.string(),
    role: v.string(),
    selectedNodeId: v.optional(v.string()),
    lastSeenAt: v.number(),
  })
    .index("by_room", ["roomCode"])
    .index("by_room_session", ["roomCode", "sessionId"]),

  drills: defineTable({
    roomCode: v.string(),
    blueprintId: v.string(),
    mode: v.union(v.literal("unguarded"), v.literal("hardened"), v.literal("custom")),
    originNodeId: v.string(),
    claimedSlaPct: v.number(),
    finalAvailabilityPct: v.number(),
    minAvailabilityPct: v.number(),
    peakRetryAmplification: v.number(),
    blastRadiusCount: v.number(),
    status: v.union(v.literal("running"), v.literal("completed")),
    currentTick: v.number(),
    ticksJson: v.string(),
    startedAt: v.number(),
    completedAt: v.optional(v.number()),
  })
    .index("by_room", ["roomCode"])
    .index("by_blueprint", ["blueprintId"]),

  drillEvents: defineTable({
    drillId: v.id("drills"),
    roomCode: v.string(),
    tick: v.number(),
    category: v.string(),
    level: v.union(v.literal("info"), v.literal("warning"), v.literal("error")),
    nodeId: v.optional(v.string()),
    message: v.string(),
    sentryEventId: v.optional(v.string()),
    createdAt: v.number(),
  }).index("by_drill", ["drillId"]),

  certificates: defineTable({
    certId: v.string(),
    roomCode: v.string(),
    topologyName: v.string(),
    originNodeName: v.string(),
    claimedSlaPct: v.number(),
    unguardedFinalSlaPct: v.number(),
    hardenedFinalSlaPct: v.number(),
    slaImprovementPts: v.number(),
    downtimeSavedPerHourSec: v.number(),
    verificationHash: v.string(),
    reportStorageId: v.optional(v.id("_storage")),
    payloadJson: v.string(),
    createdAt: v.number(),
  })
    .index("by_certId", ["certId"])
    .index("by_room", ["roomCode"]),

  scrapeCache: defineTable({
    urlHash: v.string(),
    normalizedUrl: v.string(),
    title: v.optional(v.string()),
    blueprintJson: v.string(),
    scrapedAt: v.number(),
    expiresAt: v.number(),
  })
    .index("by_urlHash", ["urlHash"])
    .index("by_expires", ["expiresAt"]),

  voiceCommands: defineTable({
    roomCode: v.string(),
    transcript: v.string(),
    parsedAction: v.string(),
    targetNodeId: v.optional(v.string()),
    summary: v.string(),
    provider: v.union(v.literal("assemblyai"), v.literal("command_bar")),
    createdAt: v.number(),
  }).index("by_room", ["roomCode"]),
});
