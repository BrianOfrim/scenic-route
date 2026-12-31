import { frameMeters, regionalStrength } from "./routeScale";

// The same square in Web Mercator is used for both rasters and every GPX point.
// North is +Y in model space. The square runs from -1 to 1 on each axis.
export type Point = [number, number];
export const divisions = 384;
export const imageSize = 1280;
const stride = divisions + 1;
const radians = Math.PI / 180;

export function project(lon: number, lat: number): Point {
  return [
    (180 + lon) / 360,
    (1 - Math.asinh(Math.tan(lat * radians)) / Math.PI) / 2,
  ];
}

export function frame(track: Point[], breaks: number[] = []) {
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity;
  for (const [x, y] of track) {
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  const cx = (left + right) / 2,
    cy = (top + bottom) / 2;
  // Allow 28% of the route's longest span on either side.
  const width = Math.max(right - left, bottom - top) * 1.56;
  const meters = frameMeters(width, cy);
  const points = track.map(
    ([x, y]): Point => [(2 * (x - cx)) / width, (2 * (cy - y)) / width],
  );
  return { cx, cy, width, meters, points, breaks };
}
export type Frame = ReturnType<typeof frame>;

export function readTrack(xml: string) {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  const track: Point[] = [];
  const breaks: number[] = [];
  for (const segment of doc.querySelectorAll("trkseg")) {
    const nodes = segment.querySelectorAll("trkpt");
    if (nodes.length < 2) continue;
    if (track.length) breaks.push(track.length);
    for (const node of nodes) {
      track.push([
        Number(node.getAttribute("lat")),
        Number(node.getAttribute("lon")),
      ]);
    }
  }
  const km = trackDistanceM(track, breaks) / 1000;
  if (!(km > 0)) throw new Error("The sample track is missing.");
  return {
    ...frame(
      track.map(([lat, lon]) => project(lon, lat)),
      breaks,
    ),
    name: doc.querySelector("metadata name, trk name")?.textContent?.trim(),
    km: String(Number(km.toFixed(1))),
  };
}

async function tile(url: string, signal: AbortSignal) {
  const response = await fetch(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(18000)]),
  });
  if (!response.ok) throw new Error("Tile unavailable");
  return createImageBitmap(await response.blob(), {
    colorSpaceConversion: "none",
  });
}

export function raster(
  f: Frame,
  photo: true,
  signal: AbortSignal,
  zoom?: number,
): Promise<HTMLCanvasElement>;
export function raster(
  f: Frame,
  photo: false,
  signal: AbortSignal,
  zoom?: number,
): Promise<Float32Array>;
export async function raster(
  f: Frame,
  photo: boolean,
  signal: AbortSignal,
  zoom?: number,
): Promise<Float32Array | HTMLCanvasElement> {
  // Request only the tiles touching the model. Keep elevation pixels intact
  // until decoded, since the RGB channels encode one fixed-point number.
  const z =
    zoom ??
    Math.min(
      photo ? 17 : 14,
      Math.ceil(Math.log2((photo ? 3 : 1.5) / f.width)),
    );
  // Preserve finer roof pixels on local routes, bounded to one extra zoom.
  if (
    zoom === undefined &&
    photo &&
    f.meters <= 10000 &&
    z < 17 &&
    f.width * 2 ** z < 5
  ) {
    try {
      return await raster(f, true, signal, z + 1);
    } catch (error) {
      if (signal.aborted) throw error;
    }
  }
  const n = 2 ** z,
    size = f.width * n;
  const x0 = f.cx * n - size / 2,
    y0 = f.cy * n - size / 2;
  const left = Math.floor(x0),
    top = Math.floor(y0);
  const canvas = document.createElement("canvas");
  canvas.width = (Math.ceil(x0 + size) - left) * 256;
  canvas.height = (Math.ceil(y0 + size) - top) * 256;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const jobs: Promise<void>[] = [];
  for (let y = top; y < y0 + size; y++)
    for (let x = left; x < x0 + size; x++) {
      // Surroundings can cross the antimeridian even when the route stays inland.
      const column = ((x % n) + n) % n;
      const url = photo
        ? "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/" +
          [z, y, column].join("/")
        : "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/" +
          [z, column, y].join("/") +
          ".png";
      jobs.push(
        tile(url, signal).then((image) => {
          ctx.drawImage(image, (x - left) * 256, (y - top) * 256);
          image.close();
        }),
      );
    }
  await Promise.all(jobs);
  const sx = (x0 - left) * 256,
    sy = (y0 - top) * 256,
    span = size * 256;
  if (photo) {
    const crop = document.createElement("canvas");
    crop.width = crop.height =
      f.meters <= 10000 ? Math.max(imageSize, Math.round(span)) : imageSize;
    const dest = crop.getContext("2d")!;
    dest.drawImage(canvas, sx, sy, span, span, 0, 0, crop.width, crop.height);
    return crop;
  }
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const values = new Float32Array(pixels.length / 4);
  for (let i = 0; i < values.length; i++)
    values[i] =
      pixels[4 * i] * 256 + pixels[4 * i + 1] + pixels[4 * i + 2] / 256 - 32768;
  const heights = new Float32Array(stride * stride);
  for (let j = 0; j < stride; j++)
    for (let i = 0; i < stride; i++) {
      const u = Math.max(
        0,
        Math.min(canvas.width - 1.001, sx + (i * span) / divisions - 0.5),
      );
      const v = Math.max(
        0,
        Math.min(canvas.height - 1.001, sy + (j * span) / divisions - 0.5),
      );
      const a = Math.floor(v) * canvas.width + Math.floor(u),
        b = a + canvas.width;
      const t = u % 1,
        r = v % 1;
      // Do not render the ocean floor as dry land.
      heights[j * stride + i] = Math.max(
        0,
        (1 - r) * (values[a] * (1 - t) + values[a + 1] * t) +
          r * (values[b] * (1 - t) + values[b + 1] * t),
      );
    }
  return heights;
}

// Interpolate the same two triangles per cell as THREE.PlaneGeometry.
export function elevation(h: Float32Array, x: number, y: number) {
  const u = ((x + 1) * divisions) / 2,
    v = ((1 - y) * divisions) / 2;
  const i = Math.min(divisions - 1, Math.floor(u)),
    j = Math.min(divisions - 1, Math.floor(v));
  const a = j * stride + i,
    b = a + stride,
    dx = u - i,
    dy = v - j;
  return dx + dy <= 1
    ? h[a] * (1 - dx - dy) + h[a + 1] * dx + h[b] * dy
    : h[b + 1] * (dx + dy - 1) + h[a + 1] * (1 - dy) + h[b] * (1 - dx);
}

// Smooth each uninterrupted track separately, before draping it on the DEM.
// One model unit is half the frame width. Keep local trails exact, then
// gradually allow up to ~1 display pixel of movement on regional overviews.
export function smoothRegionalTrack(points: Point[], meters: number): Point[] {
  const strength = regionalStrength(meters);
  if (strength <= 0 || points.length < 3) return points;
  const length = new Float64Array(points.length);
  for (let i = 1; i < points.length; i++) {
    length[i] =
      length[i - 1] +
      Math.hypot(
        points[i][0] - points[i - 1][0],
        points[i][1] - points[i - 1][1],
      );
  }
  // Sample by distance, so dense GPS clusters don't pull the line sideways.
  const total = length[length.length - 1];
  function sampler() {
    let j = 1;
    return (at: number): Point => {
      while (j < length.length - 1 && length[j] < at) j++;
      const t = (at - length[j - 1]) / (length[j] - length[j - 1] || 1);
      const [x, y] = points[j - 1];
      return [x + (points[j][0] - x) * t, y + (points[j][1] - y) * t];
    };
  }
  const maxShift = Math.min(0.0015, (40 * 2) / meters);
  const before = sampler(),
    after = sampler();
  return points.map(([x, y], i) => {
    const window = Math.min(3 * maxShift, length[i], total - length[i]);
    if (!window) return points[i];
    const a = before(length[i] - window),
      b = after(length[i] + window);
    const dx = (a[0] + b[0]) / 2 - x,
      dy = (a[1] + b[1]) / 2 - y;
    const weight = strength * Math.min(0.5, maxShift / Math.hypot(dx, dy));
    return [x + dx * weight, y + dy * weight];
  });
}

export function drape(points: Point[], heights: Float32Array) {
  const [startX, startY] = points[0];
  const path = [startX, startY, elevation(heights, startX, startY)];
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i - 1],
      dx = points[i][0] - x,
      dy = points[i][1] - y;
    if (!dx && !dy) continue;
    // Split at each grid edge and diagonal. Between crossings the surface
    // is planar, so the entire segment follows it even at high exaggeration.
    const cuts = [1];
    const crossings = (start: number, delta: number) => {
      const a = (start * divisions) / 2,
        b = ((start + delta) * divisions) / 2;
      for (
        let edge = Math.floor(Math.min(a, b)) + 1;
        edge < Math.max(a, b);
        edge++
      ) {
        cuts.push((edge - a) / (b - a));
      }
    };
    crossings(x, dx);
    crossings(y, dy);
    crossings(x - y, dx - dy);
    cuts.sort((a, b) => a - b);
    let previous = 0;
    for (const t of cuts) {
      if (t - previous < 1e-9) continue;
      previous = t;
      const a = x + dx * t,
        b = y + dy * t;
      path.push(a, b, elevation(heights, a, b));
    }
  }
  return path;
}

export type HeightLevel = { extent: number; heights: Float32Array };

// Sample in route coordinates. At each join the inner mesh owns every
// boundary vertex. Blend to the coarser DEM over the next few grid cells.
export function heightBeyond(
  x: number,
  y: number,
  inner: HeightLevel,
  outer: HeightLevel,
) {
  const radius = Math.max(Math.abs(x), Math.abs(y));
  const sample = elevation(outer.heights, x / outer.extent, y / outer.extent);
  const blend = Math.min(1, Math.max(0, (radius / inner.extent - 1) / 0.09));
  if (blend === 1) return sample;
  const edge = elevation(inner.heights, x / radius, y / radius);
  const coarseEdge = elevation(
    outer.heights,
    ((x / radius) * inner.extent) / outer.extent,
    ((y / radius) * inner.extent) / outer.extent,
  );
  return sample + (edge - coarseEdge) * (1 - blend * blend * (3 - 2 * blend));
}
import { trackDistanceM } from "../poster/crop";
