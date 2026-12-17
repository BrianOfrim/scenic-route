import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { batchLayouts, fitPoster } from "../../apps/api/src/printLayouts";
import { preparePoster } from "../../apps/web/src/poster/procedural/themes";
import { layoutsFor, supportsLayout } from "../../apps/web/src/poster/procedural/titleLayouts";

const captions = { title: "Rideau Canal & Pathway", subtitle: "Oct 17 · 21.1 km · Alex", location: "Ottawa", credit: "Map data" };
const favorites = {
  swiss: ["column-grid", "lower-margin", "quiet-field", "letterspaced"],
  modernist: ["staircase", "waterline", "book-jacket"],
};

for (const styleId of ["swiss", "modernist"] as const) {
  test(`${styleId} shuffles only its active layouts and preserves retries`, () => {
    assert.deepEqual(layoutsFor(styleId), favorites[styleId]);
    assert.ok(supportsLayout(styleId, "corner-stack"));
    assert.ok(!supportsLayout(styleId, styleId === "swiss" ? "waterline" : "quiet-field"));
    assert.equal(supportsLayout(styleId, "orbit"), false);
    const input = { ...captions, styleId, palettes: Array(10).fill("test"), batchId: "first" };
    const layouts = batchLayouts(input);
    assert.deepEqual(batchLayouts(input), layouts);
    assert.notDeepEqual(batchLayouts({ ...input, batchId: "second" }), layouts);
    const count = favorites[styleId].length;
    for (let i = 0; i + count <= layouts.length; i += count) {
      assert.deepEqual(new Set(layouts.slice(i, i + count)), new Set(favorites[styleId]));
    }
    assert.ok(layouts.every((v, i) => !i || v !== layouts[i - 1]));
  });

  test(`${styleId} renders all favorites with custom stats and empty captions`, async () => {
    const render = preparePoster(styleId, { route: [[1, 1], [2, 2], [3, 3]], breaks: [], maps: [] });
    for (const layout of layoutsFor(styleId)) {
      for (const text of [captions, { ...captions, title: "강변", subtitle: "", location: "" }]) {
        const fitted = await fitPoster(styleId, layout, text, false);
        const svg = render(styleId === "swiss" ? "midnight" : "light-rising", { ...text, ...fitted });
        assert.doesNotMatch(svg, /NaN|Infinity|undefined/);
        if (text.subtitle) {
          assert.match(svg, /Rideau Canal &amp; Pathway/);
          assert.match(svg, /Alex/);
          assert.match(svg, /21\.1/);
          assert.match(svg, /Ottawa/);
        }
        assert.doesNotMatch(svg, /<clipPath id="map"><circle/);
        if (layout === "book-jacket") assert.match(svg, /rotate\(-90\)/);
        const { info } = await sharp(Buffer.from(svg)).png().toBuffer({ resolveWithObject: true });
        assert.deepEqual([info.width, info.height], [800, 1200]);
      }
    }
  });
}

test("Quiet field continues a lake only if it spans the bottom of the map", async () => {
  const fitted = await fitPoster("swiss", "quiet-field", captions, false);
  function print(south: number) {
    const render = preparePoster("swiss", { route: [[1, 1], [1, 2]], breaks: [], maps: [{
      water: { type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: {
        type: "Polygon", coordinates: [[[0, 1], [3, 1], [3, south], [0, south], [0, 1]]],
      }}] },
    }] });
    return render("red", { ...captions, ...fitted });
  }
  assert.match(print(-1), /height="303" fill="#d9dad6"/);
  assert.match(print(0.9), /height="303" fill="#f7f6f2"/);
});

test("the composer routes all print palettes separately from image-model jobs", async () => {
  const { generationPlan, paletteChoices } = await import("../../apps/web/src/poster/procedural/themes");
  const { styleById } = await import("../../apps/web/src/poster/styles");
  const selections = { swiss: ["midnight", "red"], modernist: ["ember", "cobalt"], bauhaus: ["primary"] };
  const plan = generationPlan(["swiss", "wpa", "modernist", "bauhaus", "custom"], selections);
  assert.deepEqual(Object.fromEntries(plan.prints), selections);
  assert.equal(plan.printCount, 5);
  assert.deepEqual(plan.modelSlots.map(slot => slot.styleId), ["wpa", "custom"]);
  for (const theme of ["swiss", "modernist", "bauhaus"] as const) {
    const choices = paletteChoices(theme);
    assert.deepEqual(styleById(theme).palettes?.map(({ id, label }) => ({ id, label })), choices);
    const ids = choices.map(choice => choice.id);
    const only = generationPlan([theme], { [theme]: ids });
    assert.deepEqual(only.modelSlots, []);
    assert.deepEqual(only.prints.get(theme), ids);
  }
});

test("long procedural tracks use the same endpoints and crop indexes as the editor", async () => {
  const { posterTrack, cropPosterTrack } = await import("../../apps/api/src/posterTrack");
  const points = Array.from({ length: 10518 }, (_, i) => [51, -115 + i / 10000]);
  const activity = { latlng: JSON.stringify(points), time: null, velocity: null };
  const full = cropPosterTrack(posterTrack(activity), 0, 1199);
  assert.equal(full.route.length, 1200);
  assert.deepEqual(full.route.at(-1), points.at(-1));
  assert.equal(full.hi, 1199);

  const track = posterTrack({ ...activity, route_breaks: "[5000]",
    time: JSON.stringify(points.map((_, i) => i > 3000 ? i + 60 : i)) });
  const [stop] = track.stops;
  const [gap] = track.routeBreaks;
  const crop = cropPosterTrack(track, stop, gap + 2);
  assert.deepEqual(crop.route[0], points[3000]);
  assert.deepEqual(crop.breaks, [gap - stop]);
  assert.deepEqual(crop.route[crop.breaks[0] - 1], points[4999]);
  assert.deepEqual(crop.route[crop.breaks[0]], points[5000]);
  assert.deepEqual(crop.route.at(-1), track.simplified.points[gap + 2]);
});
