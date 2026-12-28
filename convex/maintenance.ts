import { internalMutation, internalQuery } from "./_generated/server";
import { v } from "convex/values";
import { parseIncidentCommand } from "../src/shared/commandParser";
import type { TopologyBlueprint } from "../src/shared/types";
import { scrapePool } from "./components";
import { internal } from "./_generated/api";

export const getCachedScrape = internalQuery({
  args: { urlHash: v.string() },
  handler: async (ctx, { urlHash }) => {
    const row = await ctx.db
      .query("scrapeCache")
      .withIndex("by_urlHash", (q) => q.eq("urlHash", urlHash))
      .first();
    if (!row || row.expiresAt < Date.now()) return null;
    return row;
  },
});

export const saveCachedScrape = internalMutation({
  args: {
    urlHash: v.string(),
    normalizedUrl: v.string(),
    title: v.optional(v.string()),
    blueprintJson: v.string(),
  },
  handler: async (ctx, { urlHash, normalizedUrl, title, blueprintJson }) => {
    const now = Date.now();
    const ttl = 1000 * 60 * 60 * 24; // 24h
    const existing = await ctx.db
      .query("scrapeCache")
      .withIndex("by_urlHash", (q) => q.eq("urlHash", urlHash))
      .first();
    if (existing) {
      await ctx.db.patch(existing._id, {
        title,
        blueprintJson,
        scrapedAt: now,
        expiresAt: now + ttl,
      });
    } else {
      await ctx.db.insert("scrapeCache", {
        urlHash,
        normalizedUrl,
        title,
        blueprintJson,
        scrapedAt: now,
        expiresAt: now + ttl,
      });
    }
  },
});

export const enqueueScrapeRefresh = internalMutation({
  args: { url: v.string(), roomCode: v.string() },
  handler: async (ctx, { url, roomCode }) => {
    await scrapePool.enqueueAction(ctx, internal.firecrawl.scrapeUrlAction, {
      url,
      roomCode,
    });
  },
});

export const recordVoiceCommand = internalMutation({
  args: {
    roomCode: v.string(),
    transcript: v.string(),
    provider: v.union(v.literal("assemblyai"), v.literal("command_bar")),
  },
  handler: async (ctx, { roomCode, transcript, provider }) => {
    const code = roomCode.toUpperCase();
    const room = await ctx.db
      .query("rooms")
      .withIndex("by_code", (q) => q.eq("code", code))
      .first();
    if (!room) throw new Error("Room not found");

    const blueprint = JSON.parse(room.blueprintJson) as TopologyBlueprint;
    const parsed = parseIncidentCommand(transcript, blueprint);

    await ctx.db.insert("voiceCommands", {
      roomCode: code,
      transcript: parsed.rawTranscript,
      parsedAction: parsed.action,
      targetNodeId: parsed.targetNodeId,
      summary: parsed.summary,
      provider,
      createdAt: Date.now(),
    });

    return parsed;
  },
});

export const storeCertificateReport = internalMutation({
  args: {
    certId: v.string(),
    storageId: v.id("_storage"),
  },
  handler: async (ctx, { certId, storageId }) => {
    const cert = await ctx.db
      .query("certificates")
      .withIndex("by_certId", (q) => q.eq("certId", certId))
      .first();
    if (cert) {
      await ctx.db.patch(cert._id, { reportStorageId: storageId });
    }
  },
});

export const pruneExpiredRecords = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const expiredRooms = await ctx.db
      .query("rooms")
      .withIndex("by_expires", (q) => q.lt("expiresAt", now))
      .take(50);
    for (const r of expiredRooms) {
      await ctx.db.delete(r._id);
    }

    const expiredCache = await ctx.db
      .query("scrapeCache")
      .withIndex("by_expires", (q) => q.lt("expiresAt", now))
      .take(50);
    for (const c of expiredCache) {
      await ctx.db.delete(c._id);
    }

    return { deletedRooms: expiredRooms.length, deletedCache: expiredCache.length };
  },
});
