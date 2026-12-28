"use node";
import { action } from "./_generated/server";
import { v } from "convex/values";

function parseSentryDsn(dsn: string) {
  const u = new URL(dsn);
  const publicKey = u.username;
  const projectId = u.pathname.replace(/^\//, "");
  const envelopeUrl = `${u.protocol}//${u.host}/api/${projectId}/envelope/`;
  return { publicKey, projectId, envelopeUrl };
}

/**
 * Emits a structured Sentry fault-drill event tagged with faultline.drill_id,
 * origin_node, and cascade_depth via the Sentry Envelope API.
 */
export const emitDrillTraceToSentry = action({
  args: {
    drillId: v.string(),
    topologyName: v.string(),
    originNode: v.string(),
    cascadeDepth: v.number(),
    finalAvailabilityPct: v.number(),
    peakRetryAmplification: v.number(),
  },
  handler: async (_ctx, args) => {
    const eventId = crypto.randomUUID().replace(/-/g, "");
    const dsn = process.env.SENTRY_DSN;

    const eventPayload = {
      event_id: eventId,
      timestamp: Math.floor(Date.now() / 1000),
      level: args.finalAvailabilityPct < 95 ? "error" : "info",
      platform: "node",
      logger: "faultline.cascade",
      message: {
        formatted: `[FAULTLINE] ${args.topologyName}: origin=${args.originNode} -> SLA ${args.finalAvailabilityPct}% (retry ${args.peakRetryAmplification}x)`,
      },
      tags: {
        "faultline.drill_id": args.drillId,
        origin_node: args.originNode,
        cascade_depth: String(args.cascadeDepth),
      },
      extra: {
        finalAvailabilityPct: args.finalAvailabilityPct,
        peakRetryAmplification: args.peakRetryAmplification,
      },
    };

    if (!dsn) {
      return {
        dispatched: false,
        eventId,
        mode: "structured-preview",
        payload: eventPayload,
      };
    }

    const { envelopeUrl } = parseSentryDsn(dsn);
    const header = JSON.stringify({ event_id: eventId, dsn });
    const itemHeader = JSON.stringify({ type: "event" });
    const body = `${header}\n${itemHeader}\n${JSON.stringify(eventPayload)}`;

    const resp = await fetch(envelopeUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-sentry-envelope" },
      body,
    });

    return {
      dispatched: resp.ok,
      status: resp.status,
      eventId,
      mode: "live-sentry",
      payload: eventPayload,
    };
  },
});
