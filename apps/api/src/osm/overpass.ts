import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import {
  MAX_OVERPASS_DIAGONAL_M,
  bboxDiagonal,
  tileBboxes,
  type BBox,
} from "../geo";
import { OSM_CACHE_DIR } from "../paths";
import { geographyTiming, logGeographyTiming } from "./geographyTiming";
import { logger } from "../logger";

const PUBLIC_FALLBACK = "https://overpass-api.de/api/interpreter";
const DEFAULT_ENDPOINTS = [
  "https://overpass.openstreetmap.fr/api/interpreter",
  PUBLIC_FALLBACK,
];
const USER_AGENT = "scenic-route/overpass (https://github.com/scenic-route)";
const RETRYABLE = new Set([429, 502, 503, 504]);
const MAX_ATTEMPTS = 3;
const ENDPOINT_FAILURE_THRESHOLD = 2;
const ENDPOINT_COOLDOWN_MS = 60_000;
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** Safety stop for one response. A tile past this is failed, not split. */
const MAX_RESPONSE_BYTES = 64 * 1024 * 1024;
/** Legacy query default. Automatic geography supplies a shorter server timeout. */
const QUERY_TIMEOUT_S = 180;
/** Slightly above QUERY_TIMEOUT_S so the server can return its own timeout. */
const REQUEST_TIMEOUT_MS = 190_000;
/** Independent geographic tiles fetched at once. */
const TILE_CONCURRENCY = 3;
const TAG_KEYS = [
  "highway",
  "natural",
  "amenity",
  "waterway",
  "railway",
  "landuse",
  "water",
  "place",
  "tourism",
  "historic",
  "leisure",
  "man_made",
  "route", "ref", "width", "population", "admin_level",
] as const;
const AREA_KEYS = new Set([
  "building",
  "landuse",
  "natural",
  "leisure",
  "amenity",
  "water",
  "place",
  "boundary",
]);

export type OverpassFeature = Feature<Geometry, { id: string | null; name: string | null; tags: Record<string, string> }>;

// One process-wide queue across geography, annotations, search, and client instances.
let activeRequests = 0;
const requestQueue: Array<() => void> = [];
async function withOverpassSlot<T>(run: () => Promise<T>): Promise<T> {
  if (activeRequests >= 2) await new Promise<void>(resolve => requestQueue.push(resolve));
  else activeRequests++;
  try { return await run(); }
  finally {
    const next = requestQueue.shift();
    if (next) next();
    else activeRequests--;
  }
}

export function emptyCollection(): FeatureCollection {
  return { type: "FeatureCollection", features: [] };
}

export function collection(features: Feature[]): FeatureCollection {
  return { type: "FeatureCollection", features };
}

type OverpassPoster = (query: string) => Promise<{ elements?: unknown[] }>;

export type OmittedOverpassElement = {
  type: "way" | "relation";
  id: number;
  name?: string;
  memberCount: number;
};
export type OverpassQueryStats = { responseBytes: number; omittedElements?: OmittedOverpassElement[] };

export async function queryOverpass(
  queryBody: string,
  bbox: BBox,
  warnings: string[],
  label: string,
  post: OverpassPoster = postOverpass,
  budget?: { maxTiles: number; timeoutMs: number; maxBytes: number; queryTimeoutS: number },
  stats?: OverpassQueryStats,
): Promise<FeatureCollection> {
  const queryStarted = performance.now();
  // Fail before allocating a continent-sized grid. The automatic provider switches sources much earlier.
  const estimatedTiles = Math.ceil(Math.abs(bbox[3] - bbox[1]) * 111320 / 35000)
    * Math.ceil(Math.abs(bbox[2] - bbox[0]) * 111320 * Math.max(.2, Math.cos(Math.min(Math.abs(bbox[1]), Math.abs(bbox[3])) * Math.PI / 180)) / 35000);
  if (estimatedTiles > (budget?.maxTiles ?? 256)) {
    warnings.push(`Overpass ${label} exceeds the total tile budget; skipped`);
    return emptyCollection();
  }
  const tiles = tileBboxes(bbox);
  if (tiles.length === 0 || (budget && tiles.length > budget.maxTiles) || tiles.some((tile) => bboxDiagonal(tile) > MAX_OVERPASS_DIAGONAL_M)) {
    warnings.push(`padded bbox is too large for Overpass; skipped ${label}`);
    return emptyCollection();
  }
  const merged: Feature[] = [];
  const seen = new Set<string>();
  const omitted = new Set<string>();
  let fetchMs = 0;
  let convertMs = 0;
  let fetchedTiles = 0;
  let totalBytes = 0;
  let exhausted = false;
  const deadline = Date.now() + (budget?.timeoutMs ?? Number.POSITIVE_INFINITY);

  async function loadTile(tile: BBox): Promise<void> {
    if (exhausted) return;
    if (Date.now() > deadline) {
      exhausted = true;
      warnings.push(`Overpass ${label} exceeded its time budget`);
      return;
    }
    const started = performance.now();
    try {
      const request = post(buildQuery(queryBody, tile, budget?.queryTimeoutS));
      let timer: ReturnType<typeof setTimeout> | undefined;
      const payload = budget ? await Promise.race([
        request,
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("query deadline exceeded")), Math.max(1, deadline - Date.now())); }),
      ]).finally(() => { if (timer) clearTimeout(timer); }) : await request;
      if (budget || stats) {
        totalBytes += Buffer.byteLength(JSON.stringify(payload));
        if (stats) stats.responseBytes = totalBytes;
      }
      if (budget) {
        if (totalBytes > budget.maxBytes || Date.now() > deadline) {
          exhausted = true;
          warnings.push(`Overpass ${label} exceeded its response budget`);
          return;
        }
      }
      const fetched = performance.now();
      fetchMs += fetched - started;
      fetchedTiles += 1;
      // Derived summaries carry no drawable geometry. Keep them separate from
      // request failures so a deliberate omission cannot trigger map fallback.
      for (const raw of payload.elements ?? []) {
        if (!stats || !isRecord(raw)) continue;
        const type = raw.type === "oversized_way" ? "way" : raw.type === "oversized_relation" ? "relation" : null;
        if (!type || !isRecord(raw.tags)) continue;
        const id = Number(raw.id), memberCount = Number(raw.tags.memberCount);
        if (!Number.isSafeInteger(id) || id <= 0 || !Number.isSafeInteger(memberCount) || memberCount <= 0) continue;
        const key = `${type}/${id}`;
        if (omitted.has(key)) continue;
        omitted.add(key);
        (stats.omittedElements ??= []).push({ type, id, memberCount,
          ...(typeof raw.tags.name === "string" && raw.tags.name ? { name: raw.tags.name } : {}) });
      }
      for (const feature of elementsToFeatures(payload.elements ?? [])) {
        const id = String(feature.properties?.id ?? "");
        if (id && seen.has(id)) continue;
        if (id) seen.add(id);
        merged.push(feature);
      }
      convertMs += performance.now() - fetched;
    } catch (error) {
      fetchMs += performance.now() - started;
      fetchedTiles += 1;
      if (Date.now() >= deadline) exhausted = true;
      warnings.push(`Overpass ${label} failed: ${error instanceof Error ? error.message : error}`);
    }
  }

  await runWithConcurrency(tiles, TILE_CONCURRENCY, loadTile);
  timing("query", { label, tiles: fetchedTiles, features: merged.length, fetchMs, convertMs });
  logGeographyTiming("query", { label, totalMs: performance.now() - queryStarted,
    tiles: fetchedTiles, features: merged.length, fetchMs, convertMs, responseBytes: totalBytes,
    warningCount: warnings.length });
  return collection(merged);
}

async function runWithConcurrency<T>(items: T[], limit: number, run: (item: T) => Promise<void>): Promise<void> {
  if (items.length === 0) return;
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      await run(items[index]);
    }
  });
  await Promise.all(workers);
}

export function buildQuery(body: string, bbox: BBox, timeoutS = QUERY_TIMEOUT_S): string {
  const [minLng, minLat, maxLng, maxLat] = bbox;
  const bboxQl = `${minLat.toFixed(7)},${minLng.toFixed(7)},${maxLat.toFixed(7)},${maxLng.toFixed(7)}`;
  const filled = body.replaceAll("{{bbox}}", bboxQl);
  return `[out:json][timeout:${timeoutS}][bbox:${bboxQl}];\n${filled.trim()}\n`;
}

export function unionQuery(selectors: string[], output: "geom" | "center" = "geom"): string {
  const lines = selectors.map((item) => `  ${item}({{bbox}});`).join("\n");
  return `(\n${lines}\n);\nout ${output};`;
}

export function elementsToFeatures(elements: unknown[]): OverpassFeature[] {
  const features: OverpassFeature[] = [];
  for (const raw of elements) {
    if (!raw || typeof raw !== "object") continue;
    const element = raw as Record<string, unknown>;
    const kind = element.type;
    const tags = isRecord(element.tags)
      ? Object.fromEntries(
          Object.entries(element.tags).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
        )
      : {};
    const props = {
      id: kind && element.id != null ? `${kind}/${element.id}` : null,
      name: typeof tags.name === "string" ? tags.name : null,
      tags: pickTags(tags),
    };
    if (kind === "node") {
      if (element.lat == null || element.lon == null || !Object.keys(tags).length) continue;
      features.push({
        type: "Feature",
        properties: props,
        geometry: { type: "Point", coordinates: [Number(element.lon), Number(element.lat)] },
      });
      continue;
    }
    const coords = geomCoords(element.geometry);
    if (coords.length >= 2) {
      if (isArea(coords, tags)) {
        features.push({
          type: "Feature",
          properties: props,
          geometry: { type: "Polygon", coordinates: [coords] },
        });
      } else {
        features.push({
          type: "Feature",
          properties: props,
          geometry: { type: "LineString", coordinates: coords },
        });
      }
      continue;
    }
    const members = relationMembers(element.members);
    if (members.length && isAreaRelation(tags, members)) {
      const geometry = assembleMultipolygon(members);
      if (geometry) {
        features.push({ type: "Feature", properties: props, geometry });
        continue;
      }
    }
    const memberLines = members.map((member) => member.coords);
    if (memberLines.length === 1) {
      features.push({
        type: "Feature",
        properties: props,
        geometry: { type: "LineString", coordinates: memberLines[0] },
      });
      continue;
    }
    if (memberLines.length > 1) {
      features.push({
        type: "Feature",
        properties: props,
        geometry: { type: "MultiLineString", coordinates: memberLines },
      });
      continue;
    }
    const center = isRecord(element.center) ? element.center : null;
    if (center && center.lat != null && center.lon != null) {
      features.push({
        type: "Feature",
        properties: props,
        geometry: { type: "Point", coordinates: [Number(center.lon), Number(center.lat)] },
      });
    }
  }
  return features;
}

type OverpassPayload = { elements: unknown[]; remark?: string };
type TransportTiming = { queryKey: string; attempts: number; queueMs: number; networkMs: number; retryMs: number };
type EndpointHealth = { attempts: number; successes: number; failures: number;
  successNetworkMs: number; consecutiveFailures: number; cooldownUntil: number };

function endpointHostname(endpoint: string): string {
  try { return new URL(endpoint).hostname; } catch { return "invalid-endpoint"; }
}

function timing(event: string, fields: Record<string, unknown>) {
  if (process.env.OSM_TIMING === "1") logger.debug("osm.timing", { event, ...fields });
}

/** Isolated clients let tests exercise cache and transport behavior without live OSM. */
export function createOverpassClient(options: { cacheDir?: string; fetch?: typeof fetch; now?: () => number } = {}) {
  const cacheDir = options.cacheDir ?? OSM_CACHE_DIR;
  const fetchResponse = options.fetch ?? fetch;
  const pending = new Map<string, Promise<OverpassPayload>>();
  const now = options.now ?? Date.now;
  // The default singleton shares health across geography and other OSM requests.
  // Isolated clients keep their own health, just like their in-flight requests.
  const health = new Map<string, EndpointHealth>();

  function endpointHealth(endpoint: string): EndpointHealth {
    let state = health.get(endpoint);
    if (!state) {
      state = { attempts: 0, successes: 0, failures: 0, successNetworkMs: 0,
        consecutiveFailures: 0, cooldownUntil: 0 };
      health.set(endpoint, state);
    }
    return state;
  }

  async function load(query: string): Promise<OverpassPayload> {
    const started = performance.now();
    const context = geographyTiming.getStore();
    const queryKey = createHash("sha1").update(query).digest("hex");
    const cached = readCache(query);
    const cacheReadMs = performance.now() - started;
    if (cached) {
      if (context) context.cacheHits++;
      logGeographyTiming("overpass-cache", { status: "hit", queryKey, cacheReadMs });
      timing("cache", { status: "hit" });
      return cached;
    }
    if (context) context.cacheMisses++;
    logGeographyTiming("overpass-cache", { status: "miss", queryKey, cacheReadMs });
    timing("cache", { status: "miss" });
    const metrics: TransportTiming = { queryKey, attempts: 0, queueMs: 0, networkMs: 0, retryMs: 0 };
    let outcome = "failed";
    let cacheWriteMs = 0;
    try {
      let lastError: Error | null = null;
      for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
        try {
          const payload = await postOnce(query, metrics);
          const writeStarted = performance.now();
          writeCache(query, payload);
          cacheWriteMs = performance.now() - writeStarted;
          outcome = "complete";
          return payload;
        } catch (error) {
          lastError = error instanceof Error ? error : new Error(String(error));
          const status = (error as { status?: number }).status;
          if (!status || !RETRYABLE.has(status) || attempt === MAX_ATTEMPTS - 1) {
            throw lastError;
          }
          const retryAfterMs = (error as { retryAfterMs?: number }).retryAfterMs;
          const delayMs = status === 429 ? Math.min(30_000, Math.max(15_000, retryAfterMs ?? 0)) : 1500 * (attempt + 1);
          logGeographyTiming("overpass-retry", { queryKey, status, delayMs, attempt: attempt + 1 });
          const retryStarted = performance.now();
          await sleep(delayMs);
          metrics.retryMs += performance.now() - retryStarted;
        }
      }
      throw lastError ?? new Error("Overpass request failed");
    } finally {
      logGeographyTiming("overpass-miss", { ...metrics, outcome,
        totalMs: performance.now() - started, cacheReadMs, cacheWriteMs });
    }
  }

  async function postOnce(query: string, metrics: TransportTiming): Promise<OverpassPayload> {
    const configured = process.env.OVERPASS_URL?.trim();
    const nextgisKey = process.env.NEXTGIS_OVERPASS_API_KEY?.trim();
    const nextgis = nextgisKey && `https://overpass.nextgis.com/${encodeURIComponent(nextgisKey)}/api/interpreter`;
    const endpoints = configured ? [configured] : nextgis ? [nextgis, PUBLIC_FALLBACK] : DEFAULT_ENDPOINTS;
    const available = configured ? endpoints : endpoints.filter(endpoint => endpointHealth(endpoint).cooldownUntil <= now());
    // If every endpoint is cooling down, probe only the one due to recover first.
    // Keep an explicit override usable, even when its sole endpoint is unhealthy.
    const selected = available.length ? available : [endpoints.reduce((earliest, endpoint) =>
      endpointHealth(endpoint).cooldownUntil < endpointHealth(earliest).cooldownUntil ? endpoint : earliest)];
    for (const endpoint of endpoints) {
      if (!selected.includes(endpoint)) logGeographyTiming("overpass-endpoint-skip", {
        queryKey: metrics.queryKey, endpoint: endpointHostname(endpoint),
        cooldownMs: Math.max(0, endpointHealth(endpoint).cooldownUntil - now()),
      });
    }
    let lastError: Error | null = null;
    for (const endpoint of selected) {
      try {
        return await postToEndpoint(endpoint, query, metrics);
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        const status = (lastError as Error & { status?: number }).status;
        // The keyed provider's authentication and rate limits are endpoint-specific.
        if (status === 403 || (!configured && endpoint === nextgis && (status === 401 || status === 429))) continue;
        if (status && status >= 400 && status < 500) throw lastError;
        if (lastError.message.includes("exceeded") || lastError.message.startsWith("Overpass remark:")) throw lastError;
      }
    }
    throw lastError ?? new Error("Overpass request failed");
  }

  async function postToEndpoint(endpoint: string, query: string, metrics: TransportTiming): Promise<OverpassPayload> {
    const queued = performance.now();
    return withOverpassSlot(async () => {
      const started = performance.now();
      const queueMs = started - queued;
      metrics.queueMs += queueMs;
      metrics.attempts++;
      let outcome = "failed";
      let status: number | undefined;
      let errorType: string | undefined;
      let healthFailure = false;
      try {
        const payload = await sendToEndpoint(endpoint, query);
        outcome = "complete";
        return payload;
      } catch (error) {
        status = (error as { status?: number }).status;
        errorType = error instanceof Error ? error.name : "unknown";
        // Query errors, response-size limits and Overpass remarks are not proof
        // that an endpoint is unhealthy. Count rate limits and transport faults.
        healthFailure = status === 401 || status === 403 || status === 429 || (status !== undefined && status >= 500)
          || errorType === "TimeoutError" || errorType === "TypeError";
        throw error;
      } finally {
        const networkMs = performance.now() - started;
        metrics.networkMs += networkMs;
        const state = endpointHealth(endpoint);
        state.attempts++;
        if (outcome === "complete") {
          state.successes++;
          state.successNetworkMs += networkMs;
          state.consecutiveFailures = 0;
          state.cooldownUntil = 0;
        } else {
          state.failures++;
          if (healthFailure) {
            state.consecutiveFailures++;
            if (status === 401 || status === 403 || state.consecutiveFailures >= ENDPOINT_FAILURE_THRESHOLD) state.cooldownUntil = now() + ENDPOINT_COOLDOWN_MS;
          } else {
            state.consecutiveFailures = 0;
          }
        }
        logGeographyTiming("overpass-attempt", { queryKey: metrics.queryKey,
          endpoint: endpointHostname(endpoint), attempt: metrics.attempts, queueMs, networkMs, outcome, status, errorType });
        logGeographyTiming("overpass-endpoint-health", { endpoint: endpointHostname(endpoint),
          attempts: state.attempts, successes: state.successes, failures: state.failures,
          failureRate: state.failures / state.attempts,
          averageSuccessMs: state.successes ? state.successNetworkMs / state.successes : null,
          consecutiveFailures: state.consecutiveFailures,
          cooldownMs: Math.max(0, state.cooldownUntil - now()) });
      }
    });
  }

  async function sendToEndpoint(endpoint: string, query: string): Promise<OverpassPayload> {
    const started = performance.now();
    const declaredTimeout = Number(query.match(/\[timeout:(\d+)\]/)?.[1] ?? QUERY_TIMEOUT_S);
    const response = await fetchResponse(endpoint, {
      method: "POST",
      headers: {
        "User-Agent": USER_AGENT,
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: new URLSearchParams({ data: query }),
      signal: AbortSignal.timeout(Math.min(REQUEST_TIMEOUT_MS, declaredTimeout * 1000 + 5000)),
    }).catch((error: unknown) => {
      // Fetch errors can include a URL whose path or query contains credentials.
      if (error instanceof Error && error.name === "TimeoutError") {
        throw new DOMException("Overpass request timed out", "TimeoutError");
      }
      throw new TypeError("Overpass connection failed");
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      const err = new Error(`Overpass HTTP ${response.status}`) as Error & {
        status: number; retryAfterMs?: number;
      };
      err.status = response.status;
      const retryAfter = response.headers.get("Retry-After");
      if (retryAfter) err.retryAfterMs = Number.isFinite(Number(retryAfter)) ? Number(retryAfter) * 1000 : Math.max(0, Date.parse(retryAfter) - Date.now());
      throw err;
    }
    const raw = await readCapped(response);
    let payload: OverpassPayload;
    try {
      payload = JSON.parse(raw) as OverpassPayload;
    } catch {
      throw new Error("Invalid Overpass response: expected JSON");
    }
    if (typeof payload?.remark === "string" && payload.remark) {
      throw new Error("Overpass remark: provider could not complete the query");
    }
    if (!payload || !Array.isArray(payload.elements)) throw new Error("Invalid Overpass response: missing elements array");
    timing("network", { ms: performance.now() - started, bytes: Buffer.byteLength(raw), elements: payload.elements.length });
    return payload;
  }

  function cachePath(query: string) {
    const hash = createHash("sha1").update(query).digest("hex");
    return path.join(cacheDir, `${hash}.json`);
  }

  function readCache(query: string): OverpassPayload | null {
    const file = cachePath(query);
    try {
      const stat = fs.statSync(file);
      if (stat.size > MAX_RESPONSE_BYTES || Date.now() - stat.mtimeMs > CACHE_TTL_MS) return null;
      const payload = JSON.parse(fs.readFileSync(file, "utf8")) as OverpassPayload;
      if (!payload || !Array.isArray(payload.elements) || payload.remark) return null;
      return payload;
    } catch {
      return null;
    }
  }

  function writeCache(query: string, payload: unknown) {
    try {
      fs.mkdirSync(cacheDir, { recursive: true });
      fs.writeFileSync(cachePath(query), JSON.stringify(payload));
    } catch {
      // cache is optional
    }
  }

  return (query: string): Promise<OverpassPayload> => {
    const existing = pending.get(query);
    if (existing) {
      const context = geographyTiming.getStore();
      if (context) context.inFlight++;
      logGeographyTiming("overpass-cache", { status: "in-flight", queryKey: createHash("sha1").update(query).digest("hex") });
      timing("cache", { status: "in-flight" });
      return existing;
    }
    const request = load(query).finally(() => pending.delete(query));
    pending.set(query, request);
    return request;
  };
}

const postOverpass = createOverpassClient();

async function readCapped(response: Response): Promise<string> {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { value, done } = await reader.read().catch(() => {
      throw new TypeError("Overpass response could not be read");
    });
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > MAX_RESPONSE_BYTES) {
      await reader.cancel().catch(() => {});
      throw new Error(`Overpass response exceeded ${MAX_RESPONSE_BYTES} bytes`);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function pickTags(tags: Record<string, string>) {
  const slim: Record<string, string> = {};
  for (const key of TAG_KEYS) {
    if (tags[key]) slim[key] = tags[key];
  }
  if (tags.name) slim.name = tags.name;
  return slim;
}

type RelationMember = { role: "outer" | "inner"; coords: number[][] };

/** Area relations become polygons. Route relations stay lines. */
function isAreaRelation(tags: Record<string, string>, members: RelationMember[]): boolean {
  if (tags.type === "route" || tags.route) return false;
  if (tags.natural === "coastline" || tags.natural === "cliff") return false;
  if (tags.type === "multipolygon") return true;
  return members.some((member) => member.role === "inner");
}

function relationMembers(members: unknown): RelationMember[] {
  if (!Array.isArray(members)) return [];
  const lines: RelationMember[] = [];
  for (const member of members) {
    if (!isRecord(member)) continue;
    const coords = geomCoords(member.geometry);
    if (coords.length < 2) continue;
    lines.push({ role: member.role === "inner" ? "inner" : "outer", coords });
  }
  return lines;
}

/**
 * Stitch outer and inner member ways into polygon rings.
 * Member ways are not ordered or oriented; shared endpoints are.
 * Returns null when an outer shore does not close, so the caller can keep the lines.
 */
function assembleMultipolygon(members: RelationMember[]): { type: "Polygon"; coordinates: number[][][] } | { type: "MultiPolygon"; coordinates: number[][][][] } | null {
  const outers = stitchRings(members.filter((member) => member.role === "outer").map((member) => member.coords));
  if (!outers.closed.length) return null;
  const inners = stitchRings(members.filter((member) => member.role === "inner").map((member) => member.coords));
  const holes = outers.closed.map(() => [] as number[][][]);
  for (const inner of inners.closed) {
    const sample = ringCentroid(inner);
    const host = outers.closed.findIndex((outer) => pointInLngLatRing(sample, outer));
    if (host >= 0) holes[host].push(inner);
  }
  const polygons = outers.closed.map((outer, index) => [outer, ...holes[index]]);
  if (polygons.length === 1) return { type: "Polygon", coordinates: polygons[0] };
  return { type: "MultiPolygon", coordinates: polygons };
}

function stitchRings(lines: number[][][]): { closed: number[][][]; open: number[][][] } {
  const closed: number[][][] = [];
  const openLines: number[][][] = [];
  for (const line of lines) {
    if (line.length < 2) continue;
    if (ringClosed(line)) closed.push(line);
    else openLines.push(line);
  }
  const used = new Array<boolean>(openLines.length).fill(false);
  const open: number[][][] = [];
  for (let i = 0; i < openLines.length; i += 1) {
    if (used[i]) continue;
    used[i] = true;
    let ring = openLines[i].slice();
    let grew = true;
    while (grew && !ringClosed(ring)) {
      grew = false;
      const endKey = coordKey(ring[ring.length - 1]);
      const startKey = coordKey(ring[0]);
      for (let j = 0; j < openLines.length; j += 1) {
        if (used[j]) continue;
        const line = openLines[j];
        const head = coordKey(line[0]);
        const tail = coordKey(line[line.length - 1]);
        if (head === endKey) {
          ring = ring.concat(line.slice(1));
        } else if (tail === endKey) {
          ring = ring.concat(line.slice().reverse().slice(1));
        } else if (tail === startKey) {
          ring = line.concat(ring.slice(1));
        } else if (head === startKey) {
          ring = line.slice().reverse().concat(ring.slice(1));
        } else {
          continue;
        }
        used[j] = true;
        grew = true;
        break;
      }
    }
    if (ringClosed(ring)) closed.push(ring);
    else open.push(ring);
  }
  return { closed, open };
}

function ringClosed(line: number[][]): boolean {
  if (line.length < 4) return false;
  return coordKey(line[0]) === coordKey(line[line.length - 1]);
}

function coordKey(coord: number[]): string {
  return `${coord[0].toFixed(7)},${coord[1].toFixed(7)}`;
}

function ringCentroid(ring: number[][]): [number, number] {
  const limit = ringClosed(ring) ? ring.length - 1 : ring.length;
  let x = 0;
  let y = 0;
  for (let i = 0; i < limit; i += 1) {
    x += ring[i][0];
    y += ring[i][1];
  }
  return [x / limit, y / limit];
}

function pointInLngLatRing(point: [number, number], ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const a = ring[i];
    const b = ring[j];
    const intersect = a[1] > point[1] !== b[1] > point[1] && point[0] < ((b[0] - a[0]) * (point[1] - a[1])) / (b[1] - a[1] + 0) + a[0];
    if (intersect) inside = !inside;
  }
  return inside;
}

function geomCoords(geometry: unknown): number[][] {
  if (!Array.isArray(geometry)) return [];
  const coords: number[][] = [];
  for (const item of geometry) {
    if (item && typeof item === "object" && "lat" in item && "lon" in item) {
      const row = item as { lat: number; lon: number };
      coords.push([Number(row.lon), Number(row.lat)]);
    }
  }
  return coords;
}

function isArea(coords: number[][], tags: Record<string, string>): boolean {
  if (tags.natural === "coastline" || tags.natural === "cliff") return false;
  if (coords.length < 4) return false;
  const first = coords[0];
  const last = coords[coords.length - 1];
  if (Math.abs(first[0] - last[0]) > 1e-7 || Math.abs(first[1] - last[1]) > 1e-7) return false;
  if (tags.area === "no") return false;
  if (tags.area === "yes") return true;
  if (tags.highway && tags.area !== "yes") return false;
  return Object.keys(tags).some((key) => AREA_KEYS.has(key));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
