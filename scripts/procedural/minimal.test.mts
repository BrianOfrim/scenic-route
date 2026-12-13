import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { measureTitle } from "../../apps/api/src/proceduralTitle";
import { paletteChoices, preparePoster } from "../../apps/web/src/poster/procedural/themes";
import { fitTitle, titleLayouts } from "../../apps/web/src/poster/procedural/titleLayouts";
import { styleById } from "../../apps/web/src/poster/styles";

test("Minimal extends the Swiss palette catalog and preserves breaks and marker preferences", async () => {
  const choices = paletteChoices("swiss");
  assert.deepEqual(choices.slice(0, 3), styleById("swiss").palettes!.map(({ id, label }) => ({ id, label })));
  assert.deepEqual(choices.slice(3).map(choice => choice.label), [
    "International Orange", "Burgundy", "Ultramarine", "Monochrome", "Midnight", "Kraft", "Glacier",
  ]);
  const render = preparePoster("swiss", { route: [[1, 1], [2, 2], [3, 2], [3, 3]],
    breaks: [2], maps: [], markers: false });
  const title = "Seaside & City";
  const titleBlock = await fitTitle(title, "wide-headline", false, measureTitle, "swiss");
  const input = { title, subtitle: "", location: "", credit: "", titleBlock };
  const strokes = new Set<string>();
  for (const { id } of choices) {
    const svg = render(id, input);
    assert.match(svg, /text-anchor="start"/);
    assert.match(svg, />Seaside &amp; City<\/text>/);
    assert.doesNotMatch(svg, /<circle|NaN|Infinity/);
    const route = svg.match(/<path stroke="(#[0-9a-f]+)" stroke-width="5" d="M[\d.,]+L[\d.,]+M[\d.,]+L[\d.,]+"/);
    assert.ok(route);
    strokes.add(route[1]);
  }
  assert.equal(strokes.size, choices.length);
  const midnight = render("midnight", input);
  assert.match(midnight, /fill="#191c20"/);
  assert.match(midnight, /fill="#f4f1e8"/);
  assert.match(midnight, /stroke="#b0b8bf"/);
  assert.throws(() => render("studio", input), /Invalid Minimal palette/);
});

test("Minimal exports each title treatment with supplied captions and endpoint markers", async () => {
  const render = preparePoster("swiss", { route: [[51, -115], [51.1, -115.1]], breaks: [], maps: [] });
  const title = "Martin Goodman Trail";
  for (const layout of titleLayouts) {
    const titleBlock = await fitTitle(title, layout, true, measureTitle, "swiss");
    const svg = render("process-blue", { title, titleBlock, subtitle: "21.1 km", location: "Toronto", credit: "Map data" });
    assert.equal(svg.match(/<circle /g)?.length, 2);
    assert.match(svg, />21.1 km<\/text>/);
    assert.match(svg, />Toronto<\/text>/);
    const image = await sharp(Buffer.from(svg), { density: 144 }).png().toBuffer({ resolveWithObject: true });
    assert.deepEqual([image.info.width, image.info.height], [1600, 2400]);
  }
});
