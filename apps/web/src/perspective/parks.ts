import { classifyRings, VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import { camroseBuildings, intersectsCamrose } from "./camrose";
import type { Frame, Point } from "./terrain";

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
  microsoft: { label: "Microsoft buildings", color: "#ab87ff", zone: BLOCKED },
};
export const features = Object.values(categories);
export const microsoftFeature = categories.microsoft;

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

export type Structure = {
  kind: "buildings" | "bridges";
  rings: Point[][];
  height: number;
  base: number;
  colour?: string;
};
export type ParkMap = {
  microsoftCount: number;
  structures: Structure[];
  zones: Uint8Array;
  water: Uint8Array;
  overlay: () => HTMLCanvasElement;
};

export async function tileTemplate(signal: AbortSignal) {
  const origin = "https://tiles.openfreemap.org";
  const metadata = await fetch(origin + "/planet", {
    signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
  });
  if (!metadata.ok) throw new Error("Map index unavailable");
  const template: string = (await metadata.json()).tiles[0];
  if (!template.startsWith(origin + "/planet/"))
    throw new Error("Unexpected map tile source");
  return template;
}

export async function parkMask(
  frame: Frame,
  n: number,
  signal: AbortSignal,
  tiles: Promise<string>,
) {
  return readMap(frame, n, signal, tiles, false);
}

export async function waterMask(
  frame: Frame,
  n: number,
  signal: AbortSignal,
  tiles: Promise<string>,
) {
  return (await readMap(frame, n, signal, tiles, true)).water;
}

// The surrounding terrain needs only water polygons at the image scale.
async function readMap(
  frame: Frame,
  n: number,
  signal: AbortSignal,
  tiles: Promise<string>,
  waterOnly: boolean,
) {
  const request = AbortSignal.any([signal, AbortSignal.timeout(12000)]);
  const template = await tiles;
  function layer() {
    const c = document.createElement("canvas");
    c.width = c.height = n;
    return c.getContext("2d")!;
  }
  const water = layer();
  const green = waterOnly ? water : layer(),
    blocked = waterOnly ? water : layer();
  const zoom = waterOnly
    ? Math.min(13, Math.ceil(Math.log2(2 / frame.width)))
    : 14;
  const size = 2 ** zoom,
    span = frame.width * size;
  const left = frame.cx * size - span / 2,
    top = frame.cy * size - span / 2;
  const metersPerPixel = frame.meters / n;
  const structures: Structure[] = [];
  async function draw(x: number, y: number) {
    const url = template
      .replace("{z}", String(zoom))
      .replace("{x}", String(x))
      .replace("{y}", String(y));
    const response = await fetch(url, { signal: request });
    if (!response.ok) throw new Error("Map tile unavailable");
    const tile = new VectorTile(
      new PbfReader(new Uint8Array(await response.arrayBuffer())),
    );
    for (const name of waterOnly
      ? ["water"]
      : [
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
        if (!waterOnly)
          groups[features.indexOf(feature)].push({
            path,
            polygon: f.type === 3,
          });
        const rings = f.loadGeometry();
        const project = ({ x: u, y: v }: { x: number; y: number }): Point => [
          (2 * (x - left + u / f.extent)) / span - 1,
          1 - (2 * (y - top + v / f.extent)) / span,
        ];
        const props = f.properties;
        const building = name === "building" && !props.hide_3d;
        const bridge = name === "transportation" && props.brunnel === "bridge";
        if (building || bridge) {
          // Vector tiles include a buffer. Assign each complete footprint to
          // the tile containing its centre to avoid drawing it twice.
          const owns = (ring: (typeof rings)[number]) => {
            const u = ring.reduce((sum, p) => sum + p.x, 0) / ring.length;
            const v = ring.reduce((sum, p) => sum + p.y, 0) / ring.length;
            return u >= 0 && u < f.extent && v >= 0 && v < f.extent;
          };
          if (f.type === 3) {
            for (const polygon of classifyRings(rings)) {
              if (!owns(polygon[0])) continue;
              const height = building ? Number(props.render_height) || 5 : 2;
              const base = building ? Number(props.render_min_height) || 0 : 1;
              if (height <= base) continue;
              structures.push({
                kind: building ? "buildings" : "bridges",
                height,
                base,
                colour:
                  typeof props.colour === "string" ? props.colour : undefined,
                rings: polygon.map((r) => r.slice(0, -1).map(project)),
              });
            }
          } else if (bridge) {
            const halfWidth =
              (props.class === "path"
                ? 3
                : props.class === "motorway"
                  ? 13
                  : 8) / frame.meters;
            for (const line of rings) {
              for (let j = 1; j < line.length; j++) {
                if (!owns([line[j - 1], line[j]])) continue;
                const [ax, ay] = project(line[j - 1]),
                  [bx, by] = project(line[j]);
                const length = Math.hypot(bx - ax, by - ay);
                if (!length) continue;
                const dx = ((ay - by) * halfWidth) / length,
                  dy = ((bx - ax) * halfWidth) / length;
                structures.push({
                  kind: "bridges",
                  height: 2.3,
                  base: 1.1,
                  rings: [
                    [
                      [ax + dx, ay + dy],
                      [bx + dx, by + dy],
                      [bx - dx, by - dy],
                      [ax - dx, ay - dy],
                    ],
                  ],
                });
              }
            }
          }
        }
        for (const ring of rings) {
          for (let j = 0; j < ring.length; j++) {
            const px = ((x - left + ring[j].x / f.extent) * n) / span;
            const py = ((y - top + ring[j].y / f.extent) * n) / span;
            if (j === 0) path.moveTo(px, py);
            else path.lineTo(px, py);
          }
          if (f.type === 3) path.closePath();
        }
        if (name === "water") water.fill(path, "evenodd");
        if (waterOnly) continue;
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
  let microsoftCount = 0;
  if (!waterOnly && intersectsCamrose(frame)) {
    // Preserve mapped buildings (including hidden parts), water and road
    // corridors. Use a finer mask than the tree setback on wider scenes.
    const occupied = layer();
    const size = Math.min(4096, Math.max(n, Math.ceil(frame.meters)));
    occupied.canvas.width = occupied.canvas.height = size;
    occupied.scale(size / n, size / n);
    occupied.drawImage(water.canvas, 0, 0);
    for (const category of [categories.buildings, categories.roads]) {
      occupied.lineWidth =
        (category === categories.buildings ? 6 : 2) / metersPerPixel;
      for (const { path, polygon } of groups[features.indexOf(category)]) {
        if (polygon) occupied.fill(path, "evenodd");
        occupied.stroke(path);
      }
    }
    const extra = await camroseBuildings(frame, occupied, signal).catch(
      (error) => {
        signal.throwIfAborted();
        console.warn("Camrose building data unavailable", error);
        return [];
      },
    );
    microsoftCount = extra.length;
    blocked.lineWidth = Math.max(1, 10 / metersPerPixel);
    for (const building of extra) {
      const path = new Path2D();
      for (const [x, y] of building.rings[0])
        path.lineTo(((1 + x) * n) / 2, ((1 - y) * n) / 2);
      path.closePath();
      blocked.fill(path);
      blocked.stroke(path);
      groups[features.indexOf(categories.microsoft)].push({
        path,
        polygon: true,
      });
      structures.push(building);
    }
  }
  const alpha = water.getImageData(0, 0, n, n).data;
  const coverage = new Uint8Array(n * n);
  for (let i = 0; i < coverage.length; i++) coverage[i] = alpha[i * 4 + 3];
  const result = {
    microsoftCount,
    structures,
    water: coverage,
    overlay: () => drawFeatures(groups, n),
  };
  if (waterOnly) return { ...result, zones: new Uint8Array(0) };
  const a = green.getImageData(0, 0, n, n).data,
    b = blocked.getImageData(0, 0, n, n).data;
  const mask = new Uint8Array(n * n);
  for (let i = 0; i < mask.length; i++)
    mask[i] = b[i * 4 + 3] ? BLOCKED : a[i * 4 + 3] > 127 ? PARK : 0;
  return { ...result, zones: mask };
}
