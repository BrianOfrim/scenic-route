import assert from "node:assert/strict";
import test from "node:test";
import type { LatLng } from "../../apps/api/src/geo";
import { measureTitle } from "../../apps/api/src/proceduralTitle";
import { fitTitle } from "../../apps/web/src/poster/procedural/titleLayouts";
import { routeFrame } from "../../apps/web/src/poster/procedural/map";
import { palettes, prepareModernist, renderModernist, type Palette } from "../../apps/web/src/poster/procedural/modernist";

test("fits a dateline crossing with two small geography requests", () => {
  const route: LatLng[] = [[65, 179.99], [65, -179.99]];
  const { boxes, project } = routeFrame(route);
  assert.equal(boxes.length, 2);
  for (const [west,, east] of boxes) assert.ok(east > west && east - west < 0.1);
  for (const [lat, lng] of route) {
    const [x, y] = project(lng, lat);
    assert.ok(x >= 34 && x <= 766 && y >= 204 && y <= 1106);
  }
});

test("preserves track breaks, escapes captions, and fits a stationary track", () => {
  const svg = renderModernist({ route: [[4, 3], [4, 3], [4, 3]], breaks: [2], maps: [],
    palette: "pool", title: "A & B", subtitle: "", location: "<Park>", credit: "© OpenStreetMap contributors" });
  assert.match(svg, /A &amp; B/);
  assert.match(svg, /<text [^>]*>&lt;Park&gt;<\/text>/);
  assert.match(svg, /<desc>© OpenStreetMap contributors<\/desc>/);
  assert.doesNotMatch(svg, /<text [^>]*>© OpenStreetMap contributors/);
  assert.match(svg, /stroke-width="4.8" d="M[\d.,]+L[\d.,]+M[\d.,]+"/);
  assert.doesNotMatch(svg, /NaN|Infinity/);
});

test("a batch reuses projected cliff and glacier paths without carrying over palette colors", () => {
  const route: LatLng[] = [[51, -115], [51.1, -115.1]];
  const cliffs = { type: "FeatureCollection" as const, features: [{ type: "Feature" as const, properties: {},
    geometry: { type: "LineString" as const, coordinates: [[-115, 51], [-115.05, 51.05]] } }] };
  const glaciers = { type: "FeatureCollection" as const, features: [{ type: "Feature" as const, properties: {},
    geometry: { type: "Polygon" as const, coordinates: [[[-115, 51], [-115.05, 51], [-115, 51.05], [-115, 51]]] } }] };
  const render = prepareModernist({ route, breaks: [], maps: [{ cliffs, glaciers }], markers: false });
  cliffs.features.length = glaciers.features.length = 0;
  for (const palette of Object.keys(palettes) as Palette[]) {
    const svg = render(palette, { title: "", subtitle: "", location: "", credit: "" });
    const p = palettes[palette];
    assert.match(svg, new RegExp(`stroke="${p.ink}"[^>]*><path d="M[0-9.,]+L[0-9.,]+"/>`));
    assert.match(svg, new RegExp(`fill="${p.water}"[^>]*><path d="M[0-9.,L]+Z"/>`));
    assert.ok(svg.includes(`stroke="${p.route}" stroke-width="4.8"`));
    assert.doesNotMatch(svg, /<circle/);
  }
});

test("invisible title text and XML control characters do not break poster rendering", async () => {
  assert.equal(await measureTitle("\u200b"), 0);
  const title = "River & Lake \u0001<North> 🌲";
  const titleBlock = await fitTitle(title, "corner-stack", true, measureTitle);
  const svg = renderModernist({ route: [[1, 2], [3, 4]], breaks: [], maps: [], palette: "studio",
    title, titleBlock, subtitle: "", location: "", credit: "" });
  assert.match(svg, /River &amp; Lake &lt;North&gt; 🌲/);
  assert.match(svg, /text-anchor="end"/);
  assert.doesNotMatch(svg, /\u0001|NaN|Infinity/);
});
