import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import type { Frame } from "./terrain";

export const PARK = 1;
export const BLOCKED = 2;
const avoid = new Set([
  "pitch",
  "playground",
  "stadium",
  "track",
  "sports_centre",
  "swimming_pool",
]);
const parks = new Set(["park", "garden", "recreation_ground"]);

// Paint in this order so buildings and paths stay visible inside parks.
const categories = {
  park: { label: "Parks & gardens", color: "#54e468", zone: PARK },
  sports: { label: "Sports & play", color: "#ffc44d", zone: BLOCKED },
  parking: { label: "Parking", color: "#b69afa", zone: BLOCKED },
  water: { label: "Water", color: "#19bafa", zone: BLOCKED },
  roads: { label: "Roads & paths", color: "#fff9dc", zone: BLOCKED },
  buildings: { label: "Buildings", color: "#ff719b", zone: BLOCKED },
};
export const features = Object.values(categories);

export function featureFor(layer: string, kind: string, sub: string) {
  if (layer === "building") return categories.buildings;
  if (layer === "transportation") return categories.roads;
  if (layer === "water") return categories.water;
  if (kind === "parking" || sub === "parking") return categories.parking;
  if (avoid.has(kind) || avoid.has(sub)) return categories.sports;
  if (parks.has(kind) || parks.has(sub)) return categories.park;
}

type Shape = { path: Path2D; polygon: boolean };

function drawFeatures(groups: Shape[][], n: number) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 2 * n;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(2, 2);
  ctx.lineJoin = ctx.lineCap = "round";
  groups.forEach((shapes, index) => {
    ctx.fillStyle = ctx.strokeStyle = features[index].color;
    for (const { path, polygon } of shapes) {
      if (polygon) ctx.fill(path, "evenodd");
      else ctx.stroke(path);
    }
  });
  return canvas;
}

export type ParkMap = { zones: Uint8Array; overlay: () => HTMLCanvasElement };

// Separate canvases keep exclusions authoritative across tile boundaries,
// regardless of the order in which the requests finish.
export async function parkMask(frame: Frame, n: number, signal: AbortSignal) {
  const request = AbortSignal.any([signal, AbortSignal.timeout(12000)]);
  const origin = "https://tiles.openfreemap.org";
  const metadata = await fetch(origin + "/planet", { signal: request });
  if (!metadata.ok) throw new Error("Map index unavailable");
  const template: string = (await metadata.json()).tiles[0];
  if (!template.startsWith(origin + "/planet/"))
    throw new Error("Unexpected map tile source");
  function layer() {
    const c = document.createElement("canvas");
    c.width = c.height = n;
    return c.getContext("2d")!;
  }
  const green = layer(),
    blocked = layer();
  const size = 2 ** 14,
    span = frame.width * size;
  const left = frame.cx * size - span / 2,
    top = frame.cy * size - span / 2;
  const metersPerPixel = frame.meters / n;
  async function draw(x: number, y: number) {
    const url = template
      .replace("{z}", "14")
      .replace("{x}", String(x))
      .replace("{y}", String(y));
    const response = await fetch(url, { signal: request });
    if (!response.ok) throw new Error("Map tile unavailable");
    const tile = new VectorTile(
      new PbfReader(new Uint8Array(await response.arrayBuffer())),
    );
    for (const name of [
      "landcover",
      "landuse",
      "park",
      "building",
      "water",
      "transportation",
    ]) {
      const layer = tile.layers[name];
      if (!layer) continue;
      for (let i = 0; i < layer.length; i++) {
        const f = layer.feature(i);
        const feature = featureFor(
          name,
          String(f.properties.class),
          String(f.properties.subclass),
        );
        if (
          !feature ||
          (f.type !== 3 && !(name === "transportation" && f.type === 2))
        )
          continue;
        const ctx = feature.zone === PARK ? green : blocked;
        const path = new Path2D();
        groups[features.indexOf(feature)].push({ path, polygon: f.type === 3 });
        for (const ring of f.loadGeometry()) {
          for (let j = 0; j < ring.length; j++) {
            const px = ((x - left + ring[j].x / f.extent) * n) / span;
            const py = ((y - top + ring[j].y / f.extent) * n) / span;
            if (j === 0) path.moveTo(px, py);
            else path.lineTo(px, py);
          }
          if (f.type === 3) path.closePath();
        }
        if (f.type === 3) ctx.fill(path, "evenodd");
        if (ctx === blocked) {
          // Include a crown-width setback from roofs, paths and field edges.
          ctx.lineWidth = Math.max(
            1,
            (name === "transportation" ? 14 : 10) / metersPerPixel,
          );
          ctx.stroke(path);
        }
      }
    }
  }
  const groups: Shape[][] = features.map(() => []);
  const jobs: Promise<void>[] = [];
  for (let y = Math.floor(top); y < top + span; y++)
    for (let x = Math.floor(left); x < left + span; x++) jobs.push(draw(x, y));
  await Promise.all(jobs);
  const a = green.getImageData(0, 0, n, n).data,
    b = blocked.getImageData(0, 0, n, n).data;
  const mask = new Uint8Array(n * n);
  for (let i = 0; i < mask.length; i++)
    mask[i] = b[i * 4 + 3] ? BLOCKED : a[i * 4 + 3] > 127 ? PARK : 0;
  return { zones: mask, overlay: () => drawFeatures(groups, n) };
}
