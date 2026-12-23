import { test } from "node:test";
import assert from "node:assert/strict";
import { BLOCKED, PARK, featureFor } from "./parks";
import { evergreenScale, parkTreeSite } from "./diorama";
import { classify, masks } from "./nature";
import { divisions, drape, elevation, frame, project } from "./terrain";

test("the terrain square keeps north up and preserves the complete track", () => {
  const f = frame([
    project(-116.2, 51.4),
    project(-116.18, 51.38),
    project(-116.19, 51.39),
  ]);
  assert.ok(f.points[0][0] < 0 && f.points[0][1] > 0);
  assert.ok(f.points[1][0] > 0 && f.points[1][1] < 0);
  assert.ok(f.points.every((p) => p.every((n) => Math.abs(n) < 1)));
  assert.ok(f.meters > 3450 && f.meters < 3500);
});

test("draping follows the exact triangle surface across ridges and repeated fixes", () => {
  const heights = Float32Array.from(
    { length: (divisions + 1) ** 2 },
    (_, i) => Math.sin(i) * 100,
  );
  const path = drape(
    [
      [-0.82, 0.53],
      [-0.82, 0.53],
      [0.71, -0.49],
      [0, 0],
      [-0.8, -0.6],
    ],
    heights,
  );
  assert.deepEqual(path.slice(0, 2), [-0.82, 0.53]);
  assert.deepEqual(path.slice(-3, -1), [-0.8, -0.6]);
  for (let i = 3; i < path.length; i += 3) {
    const x = (path[i] + path[i - 3]) / 2,
      y = (path[i + 1] + path[i - 2]) / 2;
    assert.ok(
      Math.abs(elevation(heights, x, y) - (path[i + 2] + path[i - 1]) / 2) <
        1e-7,
    );
  }
});

test("evergreens shrink with the terrain footprint and disappear at regional scale", () => {
  const beehive = evergreenScale(1400);
  const canal = evergreenScale(7300);
  assert.ok(beehive > canal && canal > 0);
  assert.ok(Math.abs(beehive * 1400 - canal * 7300) < 1e-6);
  assert.equal(evergreenScale(10001), 0);
  assert.equal(evergreenScale(139000), 0);
  assert.equal(evergreenScale(247000), 0);
});

test("natural surfaces distinguish lake water, mountain snow, forest and grass", () => {
  assert.equal(classify(21, 65, 70, 2100, true), "water");
  assert.equal(classify(16, 80, 52, 2168, false), "water");
  assert.equal(classify(28, 29, 24, 60, true), "water");
  assert.equal(classify(28, 29, 24, 60, false), "ground");
  assert.equal(classify(28, 29, 24, 2100, true), "ground");
  assert.equal(classify(225, 232, 241, 2200, true), "snow");
  assert.equal(classify(225, 232, 241, 70, true), "ground");
  assert.equal(classify(40, 60, 34, 900, false), "canopy");
  assert.equal(classify(105, 130, 75, 800, false), "meadow");
});

test("shore tint falls off inland and towards open water without changing the elevation mesh", () => {
  const n = 64;
  const h = new Float32Array((divisions + 1) ** 2).fill(50);
  const data = new Uint8ClampedArray(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      data.set(
        x < 12 ? [125, 110, 100, 255] : [18, 78, 83, 255],
        4 * (y * n + x),
      );
    }
  const { pixels, available } = masks(data, n, h);
  assert.equal(pixels[11 * 4], 0);
  assert.ok(pixels[12 * 4] > 0 && pixels[12 * 4] < pixels[40 * 4]);
  assert.deepEqual(available, {
    water: true,
    snow: false,
    canopy: false,
    mist: false,
  });
  assert.ok(h.every((v) => v === 50));
});

test("mapped buildings, paths, water and playing fields override park labels", () => {
  const zone = (layer: string, kind: string, sub: string) =>
    featureFor(layer, kind, sub)?.zone ?? 0;
  assert.equal(zone("landcover", "grass", "park"), PARK);
  assert.equal(featureFor("landuse", "parking", "")?.label, "Parking");
  assert.equal(featureFor("building", "park", "")?.label, "Buildings");
  assert.equal(zone("landuse", "garden", ""), PARK);
  assert.equal(zone("landcover", "grass", ""), 0);
  for (const layer of ["building", "transportation", "water"])
    assert.equal(zone(layer, "park", ""), BLOCKED);
  assert.equal(zone("landuse", "pitch", "park"), BLOCKED);
});

test("extra park trees follow wooded edges and avoid open lawns and shorelines", () => {
  const cover = new Uint8Array(25).fill(3);
  assert.equal(parkTreeSite(cover, 12, 5), false);
  cover.fill(1, 0, 5);
  assert.equal(parkTreeSite(cover, 12, 5), true);
  cover[12] = 0;
  assert.equal(parkTreeSite(cover, 12, 5), false);
  cover[12] = 1;
  cover[13] = 2;
  assert.equal(parkTreeSite(cover, 12, 5), false);
});
