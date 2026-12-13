import type { TitleBlock } from "./titleLayouts";
import type { Geometry, Position } from "geojson";
import type { BBox, LatLng } from "../../../../api/src/geo";
import type { GeographyWays } from "../../../../api/src/osm/geographyPolicy";

export const palettes = {
  studio: { paper: "#f6efdb", ink: "#34322e", water: "#494846", cover: "#b99b45", route: "#b83e23" },
  pool: { paper: "#f3ead5", ink: "#303332", water: "#76bfc3", cover: "#c7ba95", route: "#202a2c" },
  cobalt: { paper: "#faf3e3", ink: "#073c94", water: "#073c94", cover: "#bfcada", route: "#e13d25" },
  "de-stijl": { paper: "#faf9f2", ink: "#191a18", water: "#2349a0", cover: "#edba21", route: "#bd2923" },
  ember: { paper: "#ffe6c8", ink: "#45281e", water: "#b55b31", cover: "#f0b51f", route: "#981f12" },
  "light-rising": { paper: "#404854", ink: "#e8eff3", water: "#93b6d2", cover: "#a1a3a6", route: "#ffe54b" },
  "green-proof": { paper: "#f5f5e9", ink: "#19392e", water: "#8db89b", cover: "#599567", route: "#005232" },
};
export type Palette = keyof typeof palettes;
export const PROCEDURAL_MODEL = "procedural";

export type ProceduralExtent = { kind: "all" } | { kind: "corridor" | "ends"; corridorM: number }
  | { kind: "ring"; ring: [number, number][] };

export const proceduralPaletteNames: Record<Palette, string> = {
  studio: "Studio", pool: "Pool", cobalt: "Cobalt", "de-stijl": "De Stijl", ember: "Ember",
  "light-rising": "Light Rising", "green-proof": "Green Proof",
};

const width = 800, height = 1200, left = 34, top = 204, mapW = 732, mapH = 902;
const normalize = (degrees: number) => ((degrees + 180) % 360 + 360) % 360 - 180;

// A local cylindrical projection stays well-defined at high latitudes. Unwrap the
// track before fitting so a crossing of 180° occupies a single map window.
export function routeFrame(route: LatLng[]) {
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
  const scale = 0.90 * Math.min(mapW / Math.max((east - west) * cos, 0.001), mapH / Math.max(north - south, 0.001));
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

type MapInput = {
  route: LatLng[]; breaks: number[]; maps: GeographyWays[]; markers?: boolean;
};
type Captions = {
  title: string; subtitle: string; location: string; credit: string; titleBlock?: TitleBlock;
};

// Projection and path serialization are shared across every palette and title layout in a batch.
export function prepareModernist(input: MapInput) {
  const { project } = routeFrame(input.route);
  function layer(keys: string[], ink: keyof typeof palettes.studio, strokeWidth = 0, opacity = 1, studioOpacity = opacity) {
    const paths: string[] = [];
    for (const ways of input.maps) for (const key of keys) for (const f of ways[key]?.features ?? []) {
      if (!f.geometry) continue;
      const path = geometryPath(f.geometry, project);
      if (path) paths.push(`<path d="${path}"/>`);
    }
    const content = paths.join("");
    return (palette: Palette) => {
      const color = palettes[palette][ink];
      return `<g fill="${strokeWidth ? "none" : color}" fill-rule="evenodd" stroke="${strokeWidth ? color : "none"}" stroke-width="${strokeWidth}" opacity="${palette === "studio" ? studioOpacity : opacity}">${content}</g>`;
    };
  }
  const layers = [
    layer(["urban"], "cover", 0, 0.14),
    layer(["farmland", "vegetation", "rock", "beaches"], "cover", 0, 0.35),
    layer(["forest", "parks", "wetlands", "cemeteries"], "cover", 0, 0.55, 0.9),
    layer(["glaciers"], "water", 0, 0.32),
    layer(["ocean", "riverAreas", "water"], "water"),
    layer(["coastline", "waterways"], "water", 1.6),
    layer(["cliffs"], "ink", 1.2, 0.6),
    layer(["paths", "rail", "streets"], "ink", 0.85, 0.44),
    layer(["roads"], "ink", 1.35, 0.72),
  ];
  const breaks = new Set(input.breaks);
  const track = input.route.map(([lat, lng], i) => {
    const [x, y] = project(lng, lat);
    return (i === 0 || breaks.has(i) ? "M" : "L") + x.toFixed(1) + "," + y.toFixed(1);
  }).join("");
  const markers = input.markers === false ? [] : [input.route[0], input.route[input.route.length - 1]]
    .map(([lat, lng]) => project(lng, lat));

  return (palette: Palette, captions: Captions) => {
    const p = palettes[palette];
    const elements = layers.map(render => render(palette));
    // Keep a narrow paper keyline under the route where it crosses dark features.
    elements.push(`<g fill="none" stroke-linejoin="round" stroke-linecap="round"><path stroke="${p.paper}" stroke-width="7" d="${track}"/><path stroke="${p.route}" stroke-width="4.8" d="${track}"/></g>`);
    for (const [x, y] of markers) {
      elements.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5.5" stroke="${p.paper}" stroke-width="2" fill="${p.route}"/>`);
    }
    return composePoster(captions, p, elements.join(""));
  };
}

export function renderModernist(input: MapInput & Captions & { palette: Palette }) {
  return prepareModernist(input)(input.palette, input);
}

function composePoster(input: Captions, p: typeof palettes[Palette], map: string) {
  const words = input.title.trim().split(/\s+/);
  const lines = [words.join(" ")];
  if (!input.titleBlock && lines[0].length > 21 && words.length > 1) {
    let split = 1;
    while (split + 1 < words.length && Math.abs(words.slice(0, split + 1).join(" ").length - lines[0].length / 2)
      < Math.abs(words.slice(0, split).join(" ").length - lines[0].length / 2)) split++;
    lines.splice(0, 1, words.slice(0, split).join(" "), words.slice(split).join(" "));
  }
  function label(value: string, y: number, size: number, weight: number) {
    // Conservative width estimate for wider capitals and non-Latin scripts.
    const ems = Array.from(value).reduce((n, c) => n + (/[MW@]|[^\u0000-\u024f]/u.test(c) ? 1 : /[ilI .,'·]/.test(c) ? 0.32 : /[A-Z]/.test(c) ? 0.78 : 0.58), 0);
    return `<text x="400" y="${y}" font-size="${Math.min(size, 710 / Math.max(1, ems)).toFixed(2)}" font-weight="${weight}">${escapeText(value)}</text>`;
  }
  const block = input.titleBlock;
  const heading = block ? `<g text-anchor="${block.anchor}" transform="translate(${block.x},0)">
${block.lines.map((line, index) => `<text x="0" y="${block.firstBaseline + index * block.leading}" font-size="${block.size}" font-weight="700">${escapeText(line)}</text>`).join("")}
<g transform="translate(-400,0)">${label(input.subtitle, block.subtitleBaseline, 21, 600)}</g></g>` : `${lines.map((s, i) => label(s, lines.length === 1 ? 113 : 80 + i * 56, lines.length === 1 ? 70 : 58, 800)).join("")}
${label(input.subtitle, lines.length === 1 ? 156 : 174, 23, 600)}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 800 1200">
<title>${escapeText(input.title)}</title>${input.credit ? `<desc>${escapeText(input.credit)}</desc>` : ""}<defs><clipPath id="map"><rect x="${left}" y="${top}" width="${mapW}" height="${mapH}"/></clipPath></defs>
<rect width="800" height="1200" fill="${p.paper}"/>
<g font-family="Helvetica Neue, Arial, sans-serif" text-anchor="middle" fill="${p.ink}">
${heading}
<g clip-path="url(#map)">${map}</g>
${label(input.location, 1157, 22, 600)}</g></svg>`;
}
