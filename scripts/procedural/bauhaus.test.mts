import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { measureTitle } from "../../apps/api/src/proceduralTitle";
import { paletteChoices, preparePoster } from "../../apps/web/src/poster/procedural/themes";
import { fitTitle, layoutsFor } from "../../apps/web/src/poster/procedural/titleLayouts";
import { styleById } from "../../apps/web/src/poster/styles";
import type { MapInput } from "../../apps/web/src/poster/procedural/map";

const input: MapInput = { route: [[1, 1], [2, 2], [3, 2], [3, 3]], breaks: [2], maps: [] };
const captions = { title: "Martin Goodman Trail", subtitle: "21.1 km", location: "Toronto", credit: "Map data" };

test("Bauhaus renders Primary with full-width geography, track breaks and distinct endpoints", async () => {
  assert.deepEqual(paletteChoices("bauhaus"), styleById("bauhaus").palettes!.map(({ id, label }) => ({ id, label })));
  const render = preparePoster("bauhaus", input);
  const layouts = layoutsFor("bauhaus");
  assert.equal(layouts.length, 6);
  for (const layout of layouts) {
    const titleBlock = await fitTitle(captions.title, layout, true, measureTitle, "bauhaus");
    assert.equal(titleBlock.lines.join(" "), captions.title.toLowerCase());
    const svg = render("primary", { ...captions, titleBlock });
    assert.match(svg, /<clipPath id="map"><rect x="0" y="192" width="800"/);
    assert.match(svg, /aria-label="martin/);
    if (layout === "vertical") assert.match(svg, /rotate\(-90\)/);
    if (layout === "asymmetric") assert.match(svg, /M608 192L800 0V192Z/);
    if (layout === "exhibition") assert.match(svg, />21.1<\/text>/);
    assert.match(svg, /stroke="#e52019" stroke-width="6.5" d="M[\d.,]+L[\d.,]+M[\d.,]+L[\d.,]+"/);
    assert.match(svg, /<circle r="7"/);
    assert.match(svg, /<rect x="-7" y="-7"/);
    assert.doesNotMatch(svg, /NaN|Infinity|undefined/);
    const { info } = await sharp(Buffer.from(svg), { density: 144 }).png().toBuffer({ resolveWithObject: true });
    assert.deepEqual([info.width, info.height], [1600, 2400]);
  }
  assert.throws(() => render("studio", captions), /Invalid Bauhaus palette/);
});

test("Bauhaus preserves multilingual titles, escapes captions and respects hidden markers", async () => {
  const render = preparePoster("bauhaus", { ...input, markers: false });
  const title = "Montréal & 서울 <North>";
  const titleBlock = await fitTitle(title, "wide-headline", false, measureTitle, "bauhaus");
  const svg = render("primary", { title, titleBlock, subtitle: "", location: "", credit: "" });
  assert.match(svg, />montréal &amp; 서울 &lt;north&gt;<\/text>/);
  assert.doesNotMatch(svg, /<circle|<rect x="-7"|aria-label=|<north>/);
});
