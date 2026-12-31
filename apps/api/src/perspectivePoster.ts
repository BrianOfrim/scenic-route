import { frameMeters } from "../../web/src/perspective/routeScale";
import { randomUUID, createHash } from "node:crypto";
import sharp, { type OverlayOptions } from "sharp";
import {
  endpointDots,
  formats,
  lettering,
  presets,
  titlePosition,
  type Finish,
  type Perspective,
} from "../../web/src/perspective/artwork";
import {
  routeField,
  routePixels,
  treatments,
} from "../../web/src/perspective/routeInk";
import {
  newPosterId,
  PosterError,
  readPosterRecord,
  readPosterRef,
  type PosterRecord,
  type GeneratePosterBody,
} from "./poster";
import { createImage, resolveImageModel } from "./openrouter";
import { withPosterQuota } from "./posterQuota";
import { registerStagedRecord } from "./publication";
import { posterStore, rawPosterStore } from "./storage";
import { resolveReferences } from "./referenceUploads";
import { encodePosterThumb } from "./thumb";
import { posterTrack } from "./posterTrack";
import { getActivity } from "./activities";
import { query } from "./db";

export function perspectiveEnabled() {
  return (
    process.env.PERSPECTIVE_POSTERS === "true" ||
    (process.env.NODE_ENV !== "production" &&
      process.env.PERSPECTIVE_POSTERS !== "false")
  );
}

// Crop indices belong to the sampled map editor. Use the original indices
// for the projection, including both sides of every retained segment gap.
export async function perspectiveTrack(
  user: string,
  id: number,
  start: number,
  end: number,
) {
  if (!perspectiveEnabled())
    throw new PosterError("Perspective posters are disabled.", 404);
  const activity = await getActivity(user, id);
  if (!activity) throw new PosterError("Activity unavailable.", 404);
  const {
    latlng,
    simplified: { indexes },
    routeBreaks,
  } = posterTrack(activity);
  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    start < 0 ||
    end <= start ||
    end >= indexes.length
  )
    throw new PosterError("The crop no longer matches this activity.");
  const first = indexes[start];
  const points = latlng.slice(first, indexes[end] + 1);
  const breaks = routeBreaks
    .filter((i) => i > start && i <= end)
    .map((i) => indexes[i] - first);
  const revision = createHash("sha256")
    .update(JSON.stringify([points, breaks]))
    .digest("hex");
  return { points, breaks, revision };
}

function check(ok: unknown): asserts ok {
  if (!ok) throw new PosterError("Invalid perspective poster settings.");
}
export function parseFinish(f: Finish): Finish {
  check(f && typeof f === "object");
  for (const key of ["title", "subtitle", "stats"] as const) {
    check(
      typeof f[key] === "string" &&
        f[key].length <= (key === "stats" ? 800 : 400) &&
        !/[\x00-\x1f]/.test(f[key]),
    );
  }
  check(
    ["Top", "Bottom", "Auto", "Hidden"].includes(f.placement) &&
      typeof f.showRoute === "boolean",
  );
  check(
    [0, 1, 2, 3].includes(f.line) &&
      (f.color === undefined ||
        (typeof f.color === "string" && /^#[0-9a-f]{6}$/i.test(f.color))),
  );
  check(f.showMarkers === undefined || typeof f.showMarkers === "boolean");
  const {
    title,
    subtitle,
    stats,
    placement,
    showRoute,
    showMarkers,
    line,
    color,
  } = f;
  const finish = {
    title,
    subtitle,
    stats,
    placement,
    showRoute,
    showMarkers,
    line,
    color,
  };
  if (f.statSettings === undefined) return finish;
  check(f.statSettings && typeof f.statSettings === "object");
  const {
    ids,
    units,
    locationMode,
    date,
    sport,
    distanceMeters,
    people,
    caption,
  } = f.statSettings;
  check(
    Array.isArray(ids) &&
      ids.length <= 32 &&
      ids.every(
        (id) => typeof id === "string" && /^[a-zA-Z0-9_-]{1,48}$/.test(id),
      ),
  );
  check(units === "metric" || units === "imperial");
  check(locationMode === "place" || locationMode === "coordinates");
  for (const value of [date, sport])
    check(value === null || (typeof value === "string" && value.length <= 80));
  check(
    distanceMeters === null ||
      (Number.isFinite(distanceMeters) && distanceMeters >= 0),
  );
  check(
    people === null || (typeof people === "string" && people.length <= 300),
  );
  check(
    caption === undefined ||
      (typeof caption === "string" && caption.length <= 160),
  );
  return {
    ...finish,
    statSettings: {
      ids,
      units,
      locationMode,
      date,
      sport,
      distanceMeters,
      people,
      caption,
    },
  };
}
export function parsePerspective(p: Perspective): Perspective {
  if (!perspectiveEnabled())
    throw new PosterError("Perspective posters are disabled.", 404);
  check(
    p?.version === 1 &&
      typeof p.style === "string" &&
      Object.hasOwn(presets, p.style) &&
      typeof p.format === "string" &&
      Object.hasOwn(formats, p.format),
  );
  const c = p.camera;
  check(c && ["Natural", "Ghosted", "Always visible"].includes(c.visibility));
  const vector = (v: number[], n: number) =>
    Array.isArray(v) && v.length === n && v.every(Number.isFinite);
  check(
    vector(c.position, 3) &&
      vector(c.target, 3) &&
      vector(c.center, 2) &&
      vector(c.crop, 2) &&
      c.crop.every(Number.isSafeInteger) &&
      c.crop[0] >= 0 &&
      c.crop[1] > c.crop[0],
  );
  check(
    Number.isFinite(c.height) &&
      c.height >= 0.5 &&
      c.height <= 3 &&
      Number.isFinite(c.span) &&
      c.span > 0,
  );
  const { position, target, height, visibility, crop, center, span, revision } =
    c;
  const endpoints = c.endpoints;
  check(
    endpoints === undefined ||
      (Array.isArray(endpoints) &&
        endpoints.length === 2 &&
        endpoints.every(
          (point) =>
            point === null ||
            (vector(point, 2) && point.every((n: number) => n >= 0 && n <= 1)),
        )),
  );
  check(typeof revision === "string" && /^[a-f0-9]{64}$/.test(revision));
  return {
    version: 1,
    style: p.style,
    format: p.format,
    finish: parseFinish(p.finish),
    camera: {
      endpoints,
      position,
      target,
      height,
      visibility,
      crop,
      center,
      span,
      revision,
    },
  };
}

export function perspectivePrompt(direction: string) {
  return [
    "Repaint this exact aerial landscape photograph in the following style.",
    direction.trim(),
    "Trace the reference composition precisely. Preserve camera, perspective, crop, landforms, shorelines, streets and structures at their exact pixel positions. Keep any blank margins in place.",
    "No text, labels, lettering, trails drawn over the image, route lines, map markers, extra objects or new borders.",
  ].join("\n");
}

const limits = { limitInputPixels: 16_000_000 };
export async function checkCapture(p: Perspective, refs: Buffer[]) {
  const [w, h] = formats[p.format];
  check(refs.length === 2);
  for (const [i, bytes] of refs.entries()) {
    const m = await sharp(bytes, limits).metadata();
    check(
      m.width === w &&
        m.height === h &&
        m.format === (i ? "png" : "jpeg") &&
        (!i || m.hasAlpha),
    );
  }
  // Decode the mask before incurring a provider charge.
  const mask = await sharp(refs[1], limits).ensureAlpha().raw().toBuffer();
  check(mask.some((value, i) => i % 4 === 3 && value > 0));
}

export async function composePerspective(
  p: Perspective,
  background: Buffer,
  mask: Buffer,
) {
  const [width, height] = formats[p.format];
  const data = new Uint8ClampedArray(
    await sharp(mask, limits)
      .toColourspace("srgb")
      .ensureAlpha()
      .raw()
      .toBuffer(),
  );
  check(data.length === width * height * 4);
  const f = p.finish;
  const layers: OverlayOptions[] = [];
  if (f.showRoute) {
    const ink = treatments[p.style][f.line];
    if (ink) {
      const pixels = routePixels(
        routeField(
          { data, width, height },
          frameMeters(p.camera.span, p.camera.center[1]),
        ),
        ink,
        f.color,
      );
      layers.push({
        input: Buffer.from(pixels.buffer),
        raw: { width, height, channels: 4 },
      });
    } else layers.push({ input: mask });
  }
  const dots = endpointDots(f, p.camera.endpoints, width, height);
  if (dots.length) {
    const circles = dots
      .map(
        ({ cx, cy, r, fill, stroke, strokeWidth }) =>
          `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}"/>`,
      )
      .join("");
    layers.push({
      input: Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${circles}</svg>`,
      ),
    });
  }
  const svg = lettering(f, width, height, titlePosition(data, width, height));
  if (svg) layers.push({ input: Buffer.from(svg) });
  return sharp(background, limits)
    .resize(width, height, { fit: "fill" })
    .composite(layers)
    .png()
    .toBuffer();
}

// Private slots are stable across edits: aerial capture, GPS pass, generated art.
// Only the first slot may be used as a model reference.
async function publish(
  user: string,
  record: PosterRecord,
  layers: Buffer[],
  copy = false,
) {
  const png = await composePerspective(
    record.perspective!,
    layers[2],
    layers[1],
  );
  const thumb = await encodePosterThumb(png);
  const id = record.posterId;
  const indexedCopy = copy && process.env.POSTER_INDEX_ENABLED === "true";
  const store = indexedCopy ? rawPosterStore() : posterStore();
  const attempt = randomUUID(),
    prefix = indexedCopy ? `_attempts/${attempt}/` : "";
  if (indexedCopy)
    await query(
      "INSERT INTO image_storage_attempts(attempt_id,user_id) VALUES($1,$2)",
      [attempt, user],
    );
  await registerStagedRecord(record);
  const put = (suffix: string, bytes: Buffer, mime: string) =>
    store.put(user, prefix + id + suffix, bytes, mime);
  await Promise.all([
    put(".png", png, "image/png"),
    put(".thumb.webp", thumb, "image/webp"),
    ...layers.map((bytes, i) =>
      put(`.ref-${i + 1}.png`, bytes, i ? "image/png" : "image/jpeg"),
    ),
  ]);
  if (indexedCopy)
    await query(
      "INSERT INTO poster_publications(user_id,poster_id,object_prefix,record) VALUES($1,$2,$3,$4)",
      [user, id, prefix, record],
    );
  else
    await put(".json", Buffer.from(JSON.stringify(record)), "application/json");
  return record;
}
function identity() {
  const posterId = newPosterId(),
    url = `/api/posters/${posterId}`;
  return {
    posterId,
    url: url + "/image.png",
    thumbUrl: url + "/thumb.webp",
    createdAt: new Date().toISOString(),
  };
}
export async function generatePerspective(
  user: string,
  body: GeneratePosterBody,
) {
  const p = parsePerspective(body.perspective!);
  check(
    body.referenceBatchId &&
      body.styleId === "perspective" &&
      body.variants === 1,
  );
  const [start, end] = p.camera.crop;
  const { revision } = await perspectiveTrack(
    user,
    Number(body.activityId),
    start,
    end,
  );
  if (revision !== p.camera.revision)
    throw new PosterError(
      "The activity changed. Capture a new view before generating.",
    );
  const refs = await resolveReferences(user, body.referenceBatchId, true);
  const layers = refs.map((ref) => ref.bytes!);
  await checkCapture(p, layers);
  const model = resolveImageModel(body.model),
    prompt = perspectivePrompt(presets[p.style]);
  const started = Date.now();
  return withPosterQuota(
    user,
    1,
    () =>
      createImage({
        user,
        model,
        prompt,
        references: [refs[0].url],
        aspectRatio: p.format,
        n: 1,
        label: "perspective",
      }),
    async (result) => {
      const output = result.images[0];
      if (!output) throw new PosterError("No landscape returned.", 502);
      const [w, h] = formats[p.format];
      const artwork = await sharp(Buffer.from(output.b64, "base64"), limits)
        .resize(w, h, { fit: "fill" })
        .png()
        .toBuffer();
      const record: PosterRecord = {
        ...identity(),
        userId: user,
        activityId: Number(body.activityId),
        title: p.finish.title,
        subtitle: p.finish.subtitle,
        styleId: "perspective",
        styleName: p.style,
        batchId: body.referenceBatchId,
        model,
        aspectRatio: p.format,
        referenceCount: 3,
        perspective: p,
        prompt,
        cost: result.cost,
        durationMs: Date.now() - started,
        perspectiveSources: {
          imagery: "Esri World Imagery",
          elevation: "Mapzen Terrarium",
          projection: "Web Mercator",
        },
        captureHash: createHash("sha256")
          .update(layers[0])
          .update(layers[1])
          .digest("hex"),
      };
      return [await publish(user, record, [...layers, artwork])];
    },
  );
}
export async function savePerspectiveCopy(
  user: string,
  id: string,
  finish: Finish,
) {
  const source = await readPosterRecord(user, id);
  if (!source?.perspective)
    throw new PosterError("Perspective poster not found.", 404);
  const f = parseFinish(finish);
  const layers = await Promise.all(
    [1, 2, 3].map((i) => readPosterRef(user, id, i)),
  );
  const record = {
    ...source,
    ...identity(),
    previousPosterId: id,
    favorited: false,
    title: f.title,
    subtitle: f.subtitle,
    cost: 0,
    durationMs: undefined,
    perspective: { ...source.perspective, finish: f },
  };
  return publish(user, record, layers, true);
}
