import { project, type Frame, type Point } from "./terrain";
import type { Structure } from "./parks";

const [west, north] = project(-112.893, 53.044);
const [east, south] = project(-112.78, 52.969);

export function intersectsCamrose({ cx, cy, width }: Frame) {
  const half = width / 2;
  return (
    cx + half >= west &&
    cx - half <= east &&
    cy + half >= north &&
    cy - half <= south
  );
}

// The city extract contains simple roof outlines, in longitude/latitude order.
// Reject the whole outline when it touches existing map coverage. Clipping
// individual edges would leave fragments of a second roof beside an OSM house.
export async function camroseBuildings(
  frame: Frame,
  occupied: CanvasRenderingContext2D,
  signal: AbortSignal,
) {
  const { default: data } = await import("./camrose-buildings.json");
  signal.throwIfAborted();
  const n = occupied.canvas.width;
  const mask = occupied.getImageData(0, 0, n, n).data;
  const buildings: Structure[] = [];
  const metersPerUnit = frame.meters / 2;
  candidate: for (const [outline] of data.buildings) {
    const ring: Point[] = [];
    let left = n,
      top = n,
      right = 0,
      bottom = 0;
    for (const [lon, lat] of outline) {
      const [u, v] = project(lon, lat);
      const x = (2 * (u - frame.cx)) / frame.width;
      const y = (2 * (frame.cy - v)) / frame.width;
      if (Math.abs(x) >= 1 || Math.abs(y) >= 1) continue candidate;
      ring.push([x, y]);
      const col = Math.floor(((x + 1) * n) / 2);
      const row = Math.floor(((1 - y) * n) / 2);
      left = Math.min(left, col);
      right = Math.max(right, col);
      top = Math.min(top, row);
      bottom = Math.max(bottom, row);
    }
    for (let y = top; y <= bottom; y++) {
      for (let x = left; x <= right; x++) {
        if (mask[4 * (y * n + x) + 3]) continue candidate;
      }
    }
    let twiceArea = 0;
    for (let i = 0; i < ring.length; i++) {
      const [x, y] = ring[i];
      const [u, v] = ring[(i + 1) % ring.length];
      twiceArea += x * v - y * u;
    }
    const area = (Math.abs(twiceArea) * metersPerUnit ** 2) / 2;
    if (area < 15) continue;
    // Microsoft supplies no heights. Use a lower roof for detached garages
    // and the same 5 m fallback as OpenFreeMap for houses.
    const height = area < 60 ? 3 : area > 600 ? 7 : 5;
    buildings.push({ kind: "buildings", rings: [ring], base: 0, height });
  }
  return buildings;
}
