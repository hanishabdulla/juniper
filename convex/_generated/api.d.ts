/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as agents from "../agents.js";
import type * as announcements from "../announcements.js";
import type * as auth from "../auth.js";
import type * as crons from "../crons.js";
import type * as deadlineStatus from "../deadlineStatus.js";
import type * as deadlines from "../deadlines.js";
import type * as grades from "../grades.js";
import type * as http from "../http.js";
import type * as kernel from "../kernel.js";
import type * as lectures from "../lectures.js";
import type * as materials from "../materials.js";
import type * as mcp from "../mcp.js";
import type * as mcpProtocol from "../mcpProtocol.js";
import type * as modules from "../modules.js";
import type * as openai from "../openai.js";
import type * as openaiClient from "../openaiClient.js";
import type * as realtime from "../realtime.js";
import type * as revisionPlans from "../revisionPlans.js";
import type * as seed from "../seed.js";
import type * as sync from "../sync.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  agents: typeof agents;
  announcements: typeof announcements;
  auth: typeof auth;
  crons: typeof crons;
  deadlineStatus: typeof deadlineStatus;
  deadlines: typeof deadlines;
  grades: typeof grades;
  http: typeof http;
  kernel: typeof kernel;
  lectures: typeof lectures;
  materials: typeof materials;
  mcp: typeof mcp;
  mcpProtocol: typeof mcpProtocol;
  modules: typeof modules;
  openai: typeof openai;
  openaiClient: typeof openaiClient;
  realtime: typeof realtime;
  revisionPlans: typeof revisionPlans;
  seed: typeof seed;
  sync: typeof sync;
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

export declare const components: {};
