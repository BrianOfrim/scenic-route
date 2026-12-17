import type { TitleBlock } from "./titleLayouts";
import type { Geometry, Position } from "geojson";
import type { BBox, LatLng } from "../../../../api/src/geo";
import type { GeographyWays } from "../../../../api/src/osm/geographyPolicy";

const width = 800, height = 1200;
const insetFrame = { left: 34, top: 204, mapW: 732, mapH: 902, routeFit: 0.90 };
const normalize = (degrees: number) => ((degrees + 180) % 360 + 360) % 360 - 180;

// A local cylindrical projection stays well-defined at high latitudes. Unwrap the
// track before fitting so a crossing of 180° occupies a single map window.
export function routeFrame(route: LatLng[], frame = insetFrame) {
  const { left, top, mapW, mapH } = frame;
  if (route.length < 2) throw new Error("A poster needs at least two GPS points");
  let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
  let last = route[0][1];
  for (const [lat, lng] of route) {
    const x = last + normalize(lng - last);
    west = Math.min(west, x); east = Math.max(east, x);
    south = Math.min(south, lat); north = Math.max(north, lat);
    last = x;
  }
  const cx = (west + east) / 2, cy = (south + north) / 2;
  const cos = Math.max(0.001, Math.cos(cy * Math.PI / 180));
  const scale = frame.routeFit * Math.min(mapW / Math.max((east - west) * cos, 0.001), mapH / Math.max(north - south, 0.001));
  const halfX = Math.min(180, mapW / (2 * scale * cos)), halfY = mapH / (2 * scale);
  const start = normalize(cx - halfX), end = start + halfX * 2;
  const boxes: BBox[] = [];
  for (const [w, e] of [[start, Math.min(end, 180)], [-180, end - 360]]) {
    const s = Math.max(-85.05112878, cy - halfY), n = Math.min(85.05112878, cy + halfY);
    if (w < e && s < n) boxes.push([w, s, e, n]);
  }
  return { boxes, project(lng: number, lat: number) {
    return [left + mapW / 2 + normalize(lng - cx) * cos * scale, top + mapH / 2 - (lat - cy) * scale];
  }};
}

export function titleOnRight(route: LatLng[]) {
  const { project } = routeFrame(route);
  const upper = route.map(([lat, lng]) => project(lng, lat))
    .sort((a, b) => a[1] - b[1]).slice(0, Math.ceil(route.length / 4));
  return upper.reduce((sum, point) => sum + point[0], 0) / upper.length < width / 2;
}

export function escapeText(value: string) {
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff\ufffe\uffff]/gu, "")
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function geometryPath(geometry: Geometry, project: ReturnType<typeof routeFrame>["project"]): string {
  const line = (points: Position[]) => points.map(([x, y], i) => {
    const [px, py] = project(x, y);
    return (i ? "L" : "M") + px.toFixed(1) + "," + py.toFixed(1);
  }).join("");
  const polygon = (rings: Position[][]) => rings.map(r => line(r) + "Z").join("");
  switch (geometry.type) {
    case "LineString": return line(geometry.coordinates);
    case "MultiLineString": return geometry.coordinates.map(line).join("");
    case "Polygon": return polygon(geometry.coordinates);
    case "MultiPolygon": return geometry.coordinates.map(polygon).join("");
    case "GeometryCollection": return geometry.geometries.map(g => geometryPath(g, project)).join("");
    default: return "";
  }
}

export type MapInput = {
  route: LatLng[]; breaks: number[]; maps: GeographyWays[]; markers?: boolean;
};
type PrintFrame = typeof insetFrame & { round?: boolean };
export type PrintDesign = (colors: { paper: string; ink: string; water: string; route: string },
  waterAtBottom: (target: PrintFrame) => boolean) => {
    frame: PrintFrame; artwork: string;
  };
export type Captions = {
  design?: PrintDesign;
  title: string; subtitle: string; location: string; credit: string; titleBlock?: TitleBlock;
};

export function prepareMap(input: MapInput, frame = insetFrame) {
  const { project } = routeFrame(input.route, frame);
  function pathsFor(keys: string[]) {
    const paths: string[] = [];
    for (const ways of input.maps) for (const key of keys) for (const f of ways[key]?.features ?? []) {
      if (!f.geometry) continue;
      const path = geometryPath(f.geometry, project);
      if (path) paths.push(`<path d="${path}"/>`);
    }
    return paths.join("");
  }
  const breaks = new Set(input.breaks);
  const bounds = { x: 0, y: 0, radius: 0 };
  const track = input.route.map(([lat, lng], i) => {
    const [x, y] = project(lng, lat);
    const dx = x - frame.left - frame.mapW / 2, dy = y - frame.top - frame.mapH / 2;
    bounds.x = Math.max(bounds.x, Math.abs(dx));
    bounds.y = Math.max(bounds.y, Math.abs(dy));
    bounds.radius = Math.max(bounds.radius, Math.hypot(dx, dy));
    return (i === 0 || breaks.has(i) ? "M" : "L") + x.toFixed(1) + "," + y.toFixed(1);
  }).join("");
  const markers = input.markers === false ? [] : [input.route[0], input.route[input.route.length - 1]]
    .map(([lat, lng]) => project(lng, lat));

  // Reuse the projected paths across palettes, fitting the entire track inside each clip.
  function scaleFor({ mapW, mapH, round, routeFit }: PrintFrame) {
    const scale = round ? mapW / (2 * Math.max(bounds.radius, 1))
      : Math.min(mapW / (2 * Math.max(bounds.x, 1)), mapH / (2 * Math.max(bounds.y, 1)));
    return Math.min(1.25, routeFit * scale);
  }
  const cx = frame.left + frame.mapW / 2, cy = frame.top + frame.mapH / 2;

  // Continue the water color only where a lake or ocean spans the lower edge.
  // Intersect polygon rings with one scanline, respecting holes via even/odd fill.
  function waterAtBottom(target: PrintFrame) {
    const scale = scaleFor(target);
    const y = cy + (target.mapH / 2 - 1) / scale;
    const half = target.mapW / (2 * scale);
    for (const ways of input.maps) for (const key of ["water", "ocean", "riverAreas"]) {
      for (const { geometry } of ways[key]?.features ?? []) {
        const polygons = geometry?.type === "Polygon" ? [geometry.coordinates]
          : geometry?.type === "MultiPolygon" ? geometry.coordinates : [];
        for (const rings of polygons) {
          let inside = false, crosses = false;
          for (const ring of rings) {
            if (!ring.length) continue;
            let [ax, ay] = project(ring[0][0], ring[0][1]);
            for (let i = 1; i < ring.length; i++) {
              const [bx, by] = project(ring[i][0], ring[i][1]);
              if ((ay > y) !== (by > y)) {
                const x = ax + (bx - ax) * (y - ay) / (by - ay);
                if (x <= cx - half) inside = !inside;
                else if (x < cx + half) crosses = true;
              }
              ax = bx; ay = by;
            }
          }
          if (inside && !crosses) return true;
        }
      }
    }
    return false;
  }
  function print(input: Captions, colors: Parameters<PrintDesign>[0], map: string) {
    const { frame: target, artwork } = input.design!(colors, waterAtBottom);
    const { left, top, mapW, mapH } = target;
    const transform = `translate(${left + mapW / 2} ${top + mapH / 2}) scale(${scaleFor(target)}) translate(${-cx} ${-cy})`;
    return posterSvg(input, colors.paper, colors.ink, "", `<g transform="${transform}">${map}</g>`, artwork, target);
  }
  return { pathsFor, track, markers, print };
}

export function posterSvg(input: Captions, paper: string, ink: string, heading: string, map: string, footer: string, frame: PrintFrame = insetFrame, mapTransform = "") {
  const { left, top, mapW, mapH } = frame;
  const clip = frame.round ? `<circle cx="${left + mapW / 2}" cy="${top + mapH / 2}" r="${mapW / 2}"/>`
    : `<rect x="${left}" y="${top}" width="${mapW}" height="${mapH}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 800 1200">
<title>${escapeText(input.title)}</title>${input.credit ? `<desc>${escapeText(input.credit)}</desc>` : ""}<defs><clipPath id="map">${clip}</clipPath></defs>
<rect width="800" height="1200" fill="${paper}"/>
<g font-family="Helvetica Neue, Arial, sans-serif" text-anchor="middle" fill="${ink}">
${heading}
<g${mapTransform ? ` transform="${mapTransform}"` : ""} clip-path="url(#map)">${map}</g>
${footer}</g></svg>`;
}
