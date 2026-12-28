"use node";
import { action, internalAction } from "./_generated/server";
import { api, internal } from "./_generated/api";
import { v } from "convex/values";
import FirecrawlApp from "@mendable/firecrawl-js";
import {
  extractTopologyFromMarkdown,
  validatePublicScrapeUrl,
} from "../src/shared/urlParser";
import { computeCanonicalReceiptHash } from "../src/shared/physics";
import type { TopologyBlueprint } from "../src/shared/types";
import { rateLimiter } from "./components";

async function executeFirecrawlScrape(url: string) {
  const validation = validatePublicScrapeUrl(url);
  if (!validation.valid || !validation.normalizedUrl) {
    throw new Error(validation.reason ?? "Invalid URL");
  }
  const normalizedUrl = validation.normalizedUrl;
  const apiKey = process.env.FIRECRAWL_API_KEY;

  if (!apiKey) {
    // Graceful fallback when FIRECRAWL_API_KEY is not configured in dev:
    // fetches public page text directly with strict timeout so URL import still works honestly.
    const resp = await fetch(normalizedUrl, {
      headers: { "User-Agent": "FaultlineTopologyBot/1.0" },
      signal: AbortSignal.timeout(8000),
    });
    if (!resp.ok) {
      throw new Error(`Upstream returned HTTP ${resp.status}`);
    }
    const text = (await resp.text()).slice(0, 40_000);
    const titleMatch = text.match(/<title[^>]*>([^<]+)<\/title>/i);
    const blueprint = extractTopologyFromMarkdown({
      sourceUrl: normalizedUrl,
      markdown: text,
      title: titleMatch?.[1],
    });
    return { normalizedUrl, title: titleMatch?.[1], blueprint, via: "direct-fetch" as const };
  }

  const app = new FirecrawlApp({ apiKey });
  const scraped = await app.scrape(normalizedUrl, {
    formats: ["markdown"],
  });

  const markdown = scraped.markdown ?? "";
  const title = scraped.metadata?.title;
  const blueprint = extractTopologyFromMarkdown({
    sourceUrl: normalizedUrl,
    markdown,
    title,
  });

  return { normalizedUrl, title, blueprint, via: "firecrawl" as const };
}

export const scrapeUrlAction = internalAction({
  args: { url: v.string(), roomCode: v.string() },
  handler: async (ctx, { url, roomCode }): Promise<{ ok: boolean; via: string; blueprint: TopologyBlueprint }> => {
    const result = await executeFirecrawlScrape(url);
    const urlHash = computeCanonicalReceiptHash(result.normalizedUrl);
    const blueprintJson = JSON.stringify(result.blueprint);
    await ctx.runMutation(internal.maintenance.saveCachedScrape, {
      urlHash,
      normalizedUrl: result.normalizedUrl,
      title: result.title,
      blueprintJson,
    });
    await ctx.runMutation(api.rooms.setRoomBlueprint, {
      roomCode,
      blueprintJson,
    });
    return { ok: true, via: result.via, blueprint: result.blueprint };
  },
});

export const importUrlTopology = action({
  args: {
    url: v.string(),
    roomCode: v.string(),
  },
  handler: async (ctx, { url, roomCode }): Promise<{ cached: boolean; via: string; blueprint: TopologyBlueprint }> => {
    await rateLimiter.limit(ctx, "firecrawlScrape", { key: roomCode.toUpperCase(), throws: true });

    const validation = validatePublicScrapeUrl(url);
    if (!validation.valid || !validation.normalizedUrl) {
      throw new Error(validation.reason ?? "Invalid URL");
    }

    const urlHash = computeCanonicalReceiptHash(validation.normalizedUrl);
    const cached = await ctx.runQuery(internal.maintenance.getCachedScrape, { urlHash });
    if (cached) {
      await ctx.runMutation(api.rooms.setRoomBlueprint, {
        roomCode,
        blueprintJson: cached.blueprintJson,
      });
      return {
        cached: true,
        via: "cache",
        blueprint: JSON.parse(cached.blueprintJson),
      };
    }

    const result = await executeFirecrawlScrape(validation.normalizedUrl);
    const blueprintJson = JSON.stringify(result.blueprint);
    await ctx.runMutation(internal.maintenance.saveCachedScrape, {
      urlHash,
      normalizedUrl: result.normalizedUrl,
      title: result.title,
      blueprintJson,
    });
    await ctx.runMutation(api.rooms.setRoomBlueprint, {
      roomCode,
      blueprintJson,
    });

    return {
      cached: false,
      via: result.via,
      blueprint: result.blueprint,
    };
  },
});
