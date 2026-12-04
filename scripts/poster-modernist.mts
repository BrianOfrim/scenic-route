import fs from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import sharp from "sharp";
import { parseGpx, gpxToActivityFields } from "../apps/api/src/gpx";
import type { GeographyScene } from "../apps/api/src/osm/geographyPolicy";
import { palettes, renderModernist, routeFrame, titleOnRight, type Palette } from "../apps/web/src/poster/procedural/modernist";

import { titleLayouts, fitTitle, type TitleLayout } from "../apps/web/src/poster/procedural/titleLayouts";

const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  layout: { type: "string" }, help: { type: "boolean" }, palette: { type: "string", default: "all" },
  title: { type: "string" }, location: { type: "string" }, subtitle: { type: "string" },
  scene: { type: "string" }, out: { type: "string" },
}});
const choices = ["all", ...Object.keys(palettes)];
if (values.help || positionals.length !== 1) {
  console.log(`npm run poster:modernist -- activity.gpx [--palette ${choices.join("|")}] [--layout ${titleLayouts.join("|")}|all] [--title TEXT] [--subtitle TEXT] [--location TEXT] [--scene saved-geography.json] [--out DIRECTORY]`);
  process.exit(values.help ? 0 : 1);
}
const selected = values.palette === "all" ? Object.keys(palettes) : [values.palette!];
if (!selected.every(name => Object.hasOwn(palettes, name))) throw new Error(`Choose one of ${choices.join(", ")}.`);
const layouts = values.layout === "all" ? titleLayouts : [values.layout as TitleLayout | undefined];
if (values.layout && values.layout !== "all" && !titleLayouts.includes(values.layout as TitleLayout)) throw new Error("Unknown title layout.");
const file = positionals[0];
const parsed = parseGpx(await fs.readFile(file, "utf8"));
const activity = gpxToActivityFields(parsed, path.basename(file));
const frame = routeFrame(activity.latlng);
const scenes: GeographyScene[] = [];
if (values.scene) {
  const saved = JSON.parse(await fs.readFile(values.scene, "utf8"));
  const scene = saved.scene ?? saved;
  if (!scene.ways || !Array.isArray(scene.bbox)) throw new Error("Expected a saved Scenic Route geography scene.");
  scenes.push(scene);
} else {
  const { loadGeography } = await import("../apps/api/src/osm/geography");
  for (const box of frame.boxes) scenes.push(await loadGeography(box, "3:4", "auto", undefined, { route: activity.latlng }));
}
for (const scene of scenes) for (const warning of scene.warnings ?? []) console.warn(warning);
const [lat, lng] = activity.latlng[Math.floor(activity.latlng.length / 2)];
const title = values.title ?? activity.name;
const location = values.location ?? [lat, lng].map((v, i) => Math.abs(v).toFixed(3) + "° " + (i ? (v < 0 ? "W" : "E") : (v < 0 ? "S" : "N"))).join("  ·  ");
const subtitle = values.subtitle ?? [parsed.startDate?.toISOString().slice(0, 10), (activity.distance / 1000).toFixed(1) + " km"].filter(Boolean).join("  ·  ");
const dir = values.out ?? path.join("data/posters/modernist", path.parse(file).name);
await fs.mkdir(dir, { recursive: true });
// Put a corner title opposite the route’s uppermost concentration.
const right = titleOnRight(activity.latlng);
async function measureTitle(value: string) {
  const text = value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  return (await sharp({text:{text, font:"Helvetica Neue Bold 80", dpi:72}}).metadata()).width;
}
for (const layout of layouts) {
  const titleBlock = layout && await fitTitle(title, layout, right, measureTitle);
  for (const name of selected) {
    const svg = renderModernist({ route: activity.latlng, breaks: activity.routeBreaks, maps: scenes.map(s => s.ways),
      palette: name as Palette, titleBlock, title, subtitle, location,
      credit: scenes.some(s => s.source === "overpass") ? "© OpenStreetMap contributors" : scenes.length ? "Map data · Natural Earth" : "" });
    const base = path.join(dir, layout ? name + "-" + layout : name);
    await fs.writeFile(base + ".svg", svg);
    await sharp(Buffer.from(svg), { density: 144 }).png().toFile(base + ".png");
    console.log(base + ".svg", base + ".png");
  }
}
