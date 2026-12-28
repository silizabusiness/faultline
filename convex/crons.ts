import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

crons.daily(
  "prune expired guest rooms and firecrawl cache",
  { hourUTC: 4, minuteUTC: 0 },
  internal.maintenance.pruneExpiredRecords
);

export default crons;
