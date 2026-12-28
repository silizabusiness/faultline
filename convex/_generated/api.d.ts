/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as cascade from "../cascade.js";
import type * as components_ from "../components.js";
import type * as crons from "../crons.js";
import type * as firecrawl from "../firecrawl.js";
import type * as http from "../http.js";
import type * as maintenance from "../maintenance.js";
import type * as rooms from "../rooms.js";
import type * as sentry from "../sentry.js";
import type * as voice from "../voice.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  cascade: typeof cascade;
  components: typeof components_;
  crons: typeof crons;
  firecrawl: typeof firecrawl;
  http: typeof http;
  maintenance: typeof maintenance;
  rooms: typeof rooms;
  sentry: typeof sentry;
  voice: typeof voice;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  staticHosting: import("@convex-dev/static-hosting/_generated/component.js").ComponentApi<"staticHosting">;
  rateLimiter: import("@convex-dev/rate-limiter/_generated/component.js").ComponentApi<"rateLimiter">;
  drillsAggregate: import("@convex-dev/aggregate/_generated/component.js").ComponentApi<"drillsAggregate">;
  scrapePool: import("@convex-dev/workpool/_generated/component.js").ComponentApi<"scrapePool">;
};
