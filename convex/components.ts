import { RateLimiter, MINUTE } from "@convex-dev/rate-limiter";
import { TableAggregate } from "@convex-dev/aggregate";
import { Workpool } from "@convex-dev/workpool";
import { components } from "./_generated/api";
import type { DataModel } from "./_generated/dataModel";

export const rateLimiter = new RateLimiter(components.rateLimiter, {
  firecrawlScrape: { kind: "token bucket", rate: 6, period: MINUTE, capacity: 3 },
  voiceCommand: { kind: "token bucket", rate: 20, period: MINUTE, capacity: 6 },
  startDrill: { kind: "token bucket", rate: 30, period: MINUTE, capacity: 10 },
});

export const drillsAggregate = new TableAggregate<{
  Key: number;
  DataModel: DataModel;
  TableName: "certificates";
}>(components.drillsAggregate, {
  sortKey: (doc) => doc.createdAt,
  sumValue: (doc) => doc.downtimeSavedPerHourSec,
});

export const scrapePool = new Workpool(components.scrapePool, {
  maxParallelism: 3,
  retryActionsByDefault: true,
  defaultRetryBehavior: {
    maxAttempts: 3,
    initialBackoffMs: 1000,
    base: 2,
  },
});
