import * as Sentry from "@sentry/react";
import type { DrillBreadcrumb } from "../shared/types";

let initialized = false;

export function initFaultlineSentry(): boolean {
  const dsn = import.meta.env.VITE_SENTRY_DSN as string | undefined;
  if (!dsn || initialized) return Boolean(dsn);
  Sentry.init({
    dsn,
    environment: import.meta.env.MODE,
    release: "faultline@1.0.0",
    tracesSampleRate: 1.0,
  });
  initialized = true;
  return true;
}

export function isSentryLive(): boolean {
  return Boolean(import.meta.env.VITE_SENTRY_DSN);
}

export function recordDrillBreadcrumb(crumb: DrillBreadcrumb): void {
  if (!initialized) return;
  Sentry.addBreadcrumb({
    category: crumb.category,
    level: crumb.level,
    message: crumb.message,
    data: crumb.data,
  });
}

export interface CorrelatedTraceReceipt {
  eventId: string;
  mode: "live-sentry" | "structured-preview";
  timestamp: string;
  tags: {
    "faultline.drill_id": string;
    origin_node: string;
    cascade_depth: string;
  };
  message: string;
}

export function captureFaultlineDrillTrace(params: {
  drillId: string;
  topologyName: string;
  originNode: string;
  cascadeDepth: number;
  finalAvailabilityPct: number;
  peakRetryAmplification: number;
}): CorrelatedTraceReceipt {
  const tags = {
    "faultline.drill_id": params.drillId,
    origin_node: params.originNode,
    cascade_depth: String(params.cascadeDepth),
  };
  const message = `[FAULTLINE] ${params.topologyName}: origin=${params.originNode} -> SLA ${params.finalAvailabilityPct}% (retry ${params.peakRetryAmplification}x)`;

  if (initialized) {
    const eventId = Sentry.withScope((scope) => {
      scope.setTag("faultline.drill_id", tags["faultline.drill_id"]);
      scope.setTag("origin_node", tags.origin_node);
      scope.setTag("cascade_depth", tags.cascade_depth);
      scope.setLevel(params.finalAvailabilityPct < 95 ? "error" : "info");
      scope.setExtras({
        finalAvailabilityPct: params.finalAvailabilityPct,
        peakRetryAmplification: params.peakRetryAmplification,
      });
      return Sentry.captureMessage(message);
    });
    return {
      eventId,
      mode: "live-sentry",
      timestamp: new Date().toISOString(),
      tags,
      message,
    };
  }

  const localEventId = crypto.randomUUID().replace(/-/g, "");
  return {
    eventId: localEventId,
    mode: "structured-preview",
    timestamp: new Date().toISOString(),
    tags,
    message,
  };
}
