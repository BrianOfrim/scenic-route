import { measureTitle } from "./proceduralTitle";
import { createHash, randomUUID } from "node:crypto";
import sharp from "sharp";
import { themes, isTheme, preparePoster, PROCEDURAL_MODEL, type Palette, type ProceduralExtent } from "../../web/src/poster/procedural/themes";
import { titleOnRight } from "../../web/src/poster/procedural/map";
import { fitTitle, layoutsFor, type TitleLayout, type TitleBlock } from "../../web/src/poster/procedural/titleLayouts";
import { clampCrop, sliceTrackBreaks } from "../../web/src/poster/crop";
import { getActivity, parseLatLng, parseNumberArray } from "./activities";
import { query, withTransaction, type SqlClient } from "./db";
import { clipWaysSoftThenHard } from "./osm/geoExtent";
import { readOwnedGeographyScene } from "./osm/geography";
import { GEOGRAPHY_BUCKETS } from "./osm/geographyPolicy";
import { newPosterId, PosterError, sanitizePosterEditor, type PosterRecord } from "./poster";
import { rawPosterStore } from "./storage";
import { encodePosterThumb } from "./thumb";

const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
let rendering = false;

function object(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new PosterError("Invalid procedural poster request.");
  return raw as Record<string, unknown>;
}

function extentFrom(raw: unknown): ProceduralExtent {
  const extent = object(raw);
  if (extent.kind === "all") return { kind: "all" };
  if ((extent.kind === "corridor" || extent.kind === "ends") && typeof extent.corridorM === "number"
    && Number.isFinite(extent.corridorM) && extent.corridorM > 0 && extent.corridorM <= 100_000) {
    return { kind: extent.kind, corridorM: extent.corridorM };
  }
  if (extent.kind === "ring" && Array.isArray(extent.ring) && extent.ring.length >= 3 && extent.ring.length <= 5000
    && extent.ring.every(point => Array.isArray(point) && point.length === 2
      && typeof point[0] === "number" && typeof point[1] === "number" && Math.abs(point[0]) <= 180 && Math.abs(point[1]) <= 90)) {
    return { kind: "ring", ring: extent.ring };
  }
  throw new PosterError("Invalid geography extent.");
}

function caption(value: unknown, max: number) {
  if (typeof value !== "string" || value.length > max) throw new PosterError("Invalid poster text.");
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "").trim();
}

export function parseProceduralRequest(raw: unknown) {
  const body = object(raw);
  const { activityId, submissionId, sceneId } = body;
  if (typeof activityId !== "number" || !Number.isSafeInteger(activityId) || activityId < 1
    || typeof submissionId !== "string" || !UUID.test(submissionId)
    || typeof sceneId !== "string" || !/^[a-f0-9]{64}$/.test(sceneId)) throw new PosterError("Invalid poster activity or geography.");
  const styleId = body.styleId === undefined ? "modernist" : body.styleId;
  if (!isTheme(styleId)) throw new PosterError("Unknown procedural theme.");
  const { palettes } = themes[styleId];
  if (!Array.isArray(body.palettes) || !body.palettes.length || body.palettes.length > Object.keys(palettes).length
    || !body.palettes.every(palette => typeof palette === "string" && Object.hasOwn(palettes, palette))
    || (body.layout !== undefined && !layoutsFor(styleId).includes(body.layout as TitleLayout))) throw new PosterError("Choose valid palettes and a title layout.");
  const editor = sanitizePosterEditor(body.editor);
  if (!editor) throw new PosterError("Poster setup is required.");
  return {
    activityId, sceneId, styleId, batchId: `procedural-${submissionId.toLowerCase()}`,
    palettes: [...new Set(body.palettes as Palette[])], layout: body.layout as TitleLayout | undefined, editor,
    extent: extentFrom(body.extent),
    title: caption(body.title, 300), subtitle: caption(body.subtitle, 1200), location: caption(body.location, 240),
  };
}


// Each submission gets a fresh UUID. Use it to shuffle without changing the
// result on retries, and exhaust every layout before repeating one.
function batchLayouts(input: ReturnType<typeof parseProceduralRequest>) {
  const choices = layoutsFor(input.styleId).filter(layout =>
    (layout !== "exhibition" || input.subtitle) && (layout !== "vertical" || input.title));
  const seed = createHash("sha256").update(input.batchId).digest();
  const remaining: TitleLayout[] = [];
  let previous: TitleLayout | undefined;
  return input.palettes.map((_, index) => {
    if (input.layout) return input.layout;
    if (!remaining.length) remaining.push(...choices);
    const available = remaining.filter(layout => layout !== previous);
    const layout = available[seed[index % seed.length] % available.length];
    remaining.splice(remaining.indexOf(layout), 1);
    previous = layout;
    return layout;
  });
}

async function findBatch(userId: string, batchId: string, client?: SqlClient) {
  const rows = await query<{ record: PosterRecord }>(`SELECT record FROM poster_publications
    WHERE user_id=$1 AND record->>'model'=$2 AND record->>'batchId'=$3 ORDER BY (record->>'variant')::integer`,
  [userId, PROCEDURAL_MODEL, batchId], client);
  return rows.map(row => row.record);
}

export async function generateProceduralPosters(userId: string, raw: unknown): Promise<PosterRecord[]> {
  const input = parseProceduralRequest(raw);
  const existing = await findBatch(userId, input.batchId);
  if (existing.length) return existing;
  if (rendering) throw new PosterError("The poster renderer is busy. Try again shortly.", 503);
  rendering = true;
  try {
    const activity = await getActivity(userId, input.activityId);
    if (!activity) throw new PosterError("Activity not found.", 404);
    const points = parseLatLng(activity.latlng);
    if (points.length < 2) throw new PosterError("This activity needs a GPS track.");
    const [lo, hi] = clampCrop(points.length, input.editor.cropStart, input.editor.cropEnd);
    const route = points.slice(lo, hi + 1);
    const breaks = sliceTrackBreaks(parseNumberArray(activity.route_breaks ?? null), points.length, lo, hi);
    const scene = await readOwnedGeographyScene(userId, input.sceneId);
    if (!scene) throw new PosterError("This map scene has expired. Refresh the map and try again.", 409);
    const featureIds = input.editor.geographyMode === "auto" ? Object.keys(GEOGRAPHY_BUCKETS) : input.editor.featureIds;
    const buckets = new Set(featureIds.flatMap(id =>
      Object.hasOwn(GEOGRAPHY_BUCKETS, id) ? [GEOGRAPHY_BUCKETS[id]] : []));
    if (buckets.has("waterways")) buckets.add("riverAreas");
    if (input.editor.geographyMode === "auto" || buckets.has("coastline")) buckets.add("ocean");
    const ways = Object.fromEntries(Object.entries(scene.ways).filter(([id]) => buckets.has(id)));
    const extent = input.extent;
    const clipped = extent.kind === "all" ? ways : clipWaysSoftThenHard(ways, route, extent.kind, extent);
    const layouts = batchLayouts(input);
    const blocks = new Map<TitleLayout, TitleBlock>();
    for (const layout of new Set(layouts)) {
      blocks.set(layout, await fitTitle(input.title, layout, layout === "corner-stack" && titleOnRight(route), measureTitle, input.styleId));
    }
    const credit = scene.source === "overpass" ? "© OpenStreetMap contributors" : "Map data · Natural Earth";
    const store = rawPosterStore();
    const attempt = randomUUID();
    const prefix = `_attempts/${attempt}/`;
    // The existing attempt sweeper removes abandoned uploads and preserves published prefixes.
    await query("INSERT INTO image_storage_attempts(attempt_id,user_id) VALUES($1,$2)", [attempt, userId]);
    const records: PosterRecord[] = [];
    const styleName = themes[input.styleId].label;
    const render = preparePoster(input.styleId, { route, breaks, maps: [clipped], markers: input.editor.showRouteMarkers });
    for (const [index, palette] of input.palettes.entries()) {
      const layout = layouts[index];
      const titleBlock = blocks.get(layout);
      const svg = Buffer.from(render(palette, { title: input.title, subtitle: input.subtitle,
        location: input.location, credit, titleBlock }));
      const png = await sharp(svg, { density: 144 }).png().toBuffer();
      const thumb = await encodePosterThumb(png);
      const posterId = newPosterId();
      const url = `/api/posters/${posterId}`;
      const record: PosterRecord = {
        posterId, userId, activityId: input.activityId, title: input.title || input.editor.title || activity.name,
        subtitle: input.subtitle, model: PROCEDURAL_MODEL, modelName: `Procedural ${styleName}`, batchId: input.batchId,
        aspectRatio: "2:3", cost: 0, createdAt: new Date().toISOString(), styleId: input.styleId, styleName,
        paletteId: palette, referenceCount: 0, variant: records.length + 1, url: `${url}/image.png`,
        thumbUrl: `${url}/thumb.webp`, proceduralLayout: layout, proceduralExtent: extent,
        svgUrl: `${url}/image.svg`, editor: { ...input.editor, styleIds: [input.styleId], paletteIdsByStyle: { [input.styleId]: input.palettes }, cropStart: lo, cropEnd: hi, paletteId: palette },
      };
      await store.put(userId, `${prefix}${posterId}.png`, png, "image/png");
      await store.put(userId, `${prefix}${posterId}.thumb.webp`, thumb, "image/webp");
      await store.put(userId, `${prefix}${posterId}.svg`, svg, "image/svg+xml");
      records.push(record);
    }
    return await withTransaction(async client => {
      await query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`poster-batch:${userId}:${input.batchId}`], client);
      const replay = await findBatch(userId, input.batchId, client);
      if (replay.length) return replay;
      const rows = await query("SELECT id FROM activities WHERE user_id=$1 AND id=$2 FOR UPDATE",
        [userId, input.activityId], client);
      if (!rows.length) throw new PosterError("Activity not found.", 404);
      for (const record of records) {
        await query("INSERT INTO poster_publications(user_id,poster_id,object_prefix,record) VALUES($1,$2,$3,$4)",
          [userId, record.posterId, prefix, record], client);
      }
      return records;
    });
  } finally {
    rendering = false;
  }
}
