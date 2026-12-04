import assert from "node:assert/strict";
import test from "node:test";
import type { LatLng } from "../../apps/api/src/geo";
import { routeFrame, renderModernist } from "../../apps/web/src/poster/procedural/modernist";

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
