import { endpointDots, type Finish } from "./artwork";
import { routeField, routePixels, treatments } from "./routeInk";
import { forestDensity, outerForest } from "./forest";
import { sector } from "./surroundings";
import { makeStructures } from "./structures";
import { defaults } from "./nature";
import { facadeColour, roofColour } from "./architecture";
import { Color, Group, PerspectiveCamera, Vector2, Vector3 } from "three";
import { clearSight, compositions, fieldOfView, scout } from "./scout";
import { test } from "node:test";
import assert from "node:assert/strict";
import { BLOCKED, PARK, featureFor } from "./parks";
import {
  evergreenScale,
  parkTreeSite,
  firHeight,
  crownWidth,
  firTaper,
} from "./diorama";
import { classify, masks } from "./nature";
import {
  divisions,
  drape,
  smoothRegionalTrack,
  elevation,
  frame,
  project,
  heightBeyond,
} from "./terrain";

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

test("fir dimensions follow the physical map scale and taper on upper slopes", () => {
  const width = 1429;
  const meters = (evergreenScale(width) * width) / 2;
  assert.ok(Math.abs(meters * firHeight - 18) < 1e-9);
  assert.ok(Math.abs(meters * crownWidth - 5.7) < 1e-9);
  assert.equal(firTaper(65), 1);
  assert.equal(firTaper(2100), 1);
  assert.ok(firTaper(2100) > firTaper(2250));
  assert.ok(firTaper(2250) > firTaper(2400));
  assert.equal(firTaper(2600), 0.55);
  assert.equal(evergreenScale(900), evergreenScale(1250));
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

test("imagery fallback gives banks and open water consistent shading without changing elevation", () => {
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
  assert.equal(pixels[12 * 4], 128);
  assert.equal(pixels[12 * 4], pixels[40 * 4]);
  assert.deepEqual(available, {
    water: true,
    snow: false,
    canopy: false,
    mist: false,
  });
  assert.ok(h.every((v) => v === 50));
});

test("mapped river banks, narrow channels and islands retain their coverage", () => {
  const n = 32;
  const heights = new Float32Array((divisions + 1) ** 2).fill(62);
  const data = new Uint8ClampedArray(4 * n * n);
  const water = new Uint8Array(n * n);
  for (let i = 0; i < water.length; i++) {
    data.set([28, 29, 24, 255], 4 * i);
    const x = i % n;
    water[i] = x === 1 || x >= 5 ? 255 : x === 4 ? 128 : 0;
  }
  water[12] = 0;
  const { pixels, cover } = masks(data, n, heights, water);
  assert.equal(pixels[4], pixels[8 * 4]);
  assert.equal(pixels[5 * 4], pixels[8 * 4]);
  assert.equal(pixels[4 * 4], 64);
  assert.equal(pixels[12 * 4], 0);
  assert.equal(cover[12], 0);
  assert.equal(cover[1], 2);
  assert.equal(masks(data, n, heights.fill(0)).pixels[4], 255);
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

test("terrain sightlines detect a ridge between the camera and the route", () => {
  const h = new Float32Array((divisions + 1) ** 2);
  const p = new Vector3(0, 0.5, 0),
    eye = new Vector3(0, -2, 1);
  assert.equal(clearSight(p, eye, h), true);
  const ridge = (divisions / 2) * (divisions + 1);
  h.fill(0.6, ridge, ridge + divisions + 1);
  assert.equal(clearSight(p, eye, h), false);
  assert.equal(clearSight(p, new Vector3(0, -2, 5), h), true);
});

test("camera scout produces distinct views and frames every route point in portrait and landscape", () => {
  const h = new Float32Array((divisions + 1) ** 2);
  const route = drape(
    [
      [-0.6, -0.45],
      [0, -0.2],
      [-0.1, 0.35],
      [0.6, 0.4],
    ],
    h,
  );
  for (const aspect of [2 / 3, 1.5]) {
    const views = scout(route, h, -0.065, 1, aspect);
    assert.deepEqual(
      views.map((s) => s.name),
      compositions,
    );
    assert.equal(new Set(views.map((s) => s.bearing + ":" + s.tilt)).size, 6);
    for (const shot of views) {
      assert.equal(shot.visible, 1);
      const camera = new PerspectiveCamera(fieldOfView, aspect, 0.008, 30);
      camera.up.set(0, 0, 1);
      camera.position.copy(shot.position);
      camera.lookAt(shot.target);
      camera.updateMatrixWorld();
      for (let i = 0; i < route.length; i += 3) {
        const p = new Vector3().fromArray(route, i).project(camera);
        assert.ok(
          Math.max(Math.abs(p.x), Math.abs(p.y)) <= 0.951 && Math.abs(p.z) < 1,
        );
      }
      if (shot.name === "Miniature") {
        for (const x of [-1, 1])
          for (const y of [-1, 1])
            for (const z of [0, -0.065]) {
              const p = new Vector3(x, y, z).project(camera);
              assert.ok(Math.max(Math.abs(p.x), Math.abs(p.y)) <= 0.851);
            }
      }
    }
  }
});

test("structures stay anchored and keep physical heights as relief changes", () => {
  const h = new Float32Array((divisions + 1) ** 2).fill(10);
  const scene = new Group();
  const assets = makeStructures(
    scene,
    [
      {
        kind: "buildings",
        rings: [
          [
            [0, 0],
            [0.01, 0],
            [0.01, 0.01],
            [0, 0.01],
          ],
        ],
        height: 5,
        base: 0,
      },
      {
        kind: "bridges",
        rings: [
          [
            [0.2, 0],
            [0.25, 0],
            [0.25, 0.01],
            [0.2, 0.01],
          ],
        ],
        height: 2,
        base: 1,
      },
    ],
    h,
    0,
    0.001,
  );
  const roof = assets.buildings!.mesh.geometry.getAttribute("position");
  const deck = assets.bridges!.mesh.geometry.getAttribute("position");
  assert.ok(Math.abs(roof.getZ(4) - 0.015) < 1e-7);
  assets.update(3, { ...defaults, bridges: false });
  assert.equal(assets.bridges!.mesh.visible, false);
  assert.equal(assets.buildings!.mesh.visible, true);
  assert.ok(Math.abs(roof.getZ(4) - 0.035) < 1e-7);
  assert.ok(Math.abs(deck.getZ(0) - 0.032) < 1e-7);
  assets.update(1, { ...defaults, buildings: false });
  assert.equal(assets.bridges!.mesh.visible, true);
  assert.equal(assets.buildings!.mesh.visible, false);
});

test("buildings preserve courtyards and omit footprints off the model", () => {
  const assets = makeStructures(
    new Group(),
    [
      {
        kind: "buildings",
        rings: [
          [
            [0, 0],
            [0.1, 0],
            [0.1, 0.1],
            [0, 0.1],
          ],
          [
            [0.025, 0.025],
            [0.025, 0.075],
            [0.075, 0.075],
            [0.075, 0.025],
          ],
        ],
        height: 12,
        base: 0,
      },
      {
        kind: "buildings",
        rings: [
          [
            [0.98, 0],
            [1.01, 0],
            [1.01, 0.2],
            [0.98, 0.2],
          ],
        ],
        height: 5,
        base: 0,
      },
    ],
    new Float32Array((divisions + 1) ** 2),
    0,
    0.001,
  );
  const geo = assets.buildings!.mesh.geometry;
  // Eight roof triangles and two triangles per wall and parapet.
  assert.equal(geo.getIndex()!.count, (8 + 16 + 16) * 3);
  assert.equal(
    geo.getAttribute("surfaceDetail").count,
    geo.getAttribute("position").count,
  );
  assert.equal(assets.bridges, undefined);
});

test("roof samples use north-up imagery and skip vegetation and shadows", () => {
  const image = {
    width: 2,
    height: 2,
    data: new Uint8ClampedArray([
      170, 100, 70, 255, 42, 122, 55, 255, 20, 20, 20, 255, 120, 130, 180, 255,
    ]),
  };
  const fallback = new Color(0x777777);
  const points = [
    new Vector2(-1, 1),
    new Vector2(0, 1),
    new Vector2(0, 0),
    new Vector2(1, 1),
    new Vector2(-1, -1),
  ];
  const sampled = roofColour(image, points, [[0, 1, 2]], fallback);
  assert.ok(sampled.r > sampled.b);
  assert.equal(
    roofColour(
      image,
      points,
      [
        [1, 2, 3],
        [1, 2, 4],
      ],
      fallback,
    ),
    fallback,
  );
  assert.equal(fallback.getHex(), 0x777777);
});
test("mapped wall colours take priority and unsupported tags use a stable palette", () => {
  assert.ok(facadeColour("red", 0, 15).equals(facadeColour("#ff0000", 0, 15)));
  assert.ok(
    facadeColour("unknown", 1, 15).equals(facadeColour(undefined, 1, 15)),
  );
  assert.ok(!facadeColour("red", 0, 15).equals(facadeColour(undefined, 0, 15)));
});

test("surrounding terrain joins every central edge without moving route elevations", () => {
  const stride = divisions + 1;
  const heights = Float32Array.from(
    { length: stride * stride },
    (_, i) => (i % stride) + Math.floor(i / stride) * 2,
  );
  const coarse = new Float32Array(heights.length).fill(23);
  const inner = { extent: 1, heights },
    outer = { extent: 3, heights: coarse };
  const start = [stride * (stride - 1), stride * stride - 1, divisions, 0];
  const step = [1, -stride, -1, stride];
  for (let side = 0; side < 4; side++) {
    const geo = sector(inner, outer, side, 0, 1);
    const p = geo.getAttribute("position"),
      uv = geo.getAttribute("uv");
    for (let i = 0; i < stride; i++) {
      assert.equal(p.getZ(i), heights[start[side] + i * step[side]]);
      assert.equal(p.getZ(p.count - stride + i), 23);
      assert.ok(Math.abs(uv.getX(i) - (0.5 + p.getX(i) / 6)) < 1e-6);
      assert.ok(Math.abs(uv.getY(i) - (0.5 + p.getY(i) / 6)) < 1e-6);
    }
    geo.dispose();
  }
  assert.equal(heightBeyond(3, 0, outer, { extent: 12, heights }), 23);
});

test("only landscape sightlines include distant terrain", () => {
  const h = new Float32Array((divisions + 1) ** 2);
  const ridge = h.slice();
  ridge.fill(
    1,
    Math.floor(0.74 * divisions) * (divisions + 1),
    Math.floor(0.8 * divisions) * (divisions + 1),
  );
  const point = new Vector3(0, 0, 0),
    eye = new Vector3(0, -2, 1);
  assert.ok(clearSight(point, eye, h));
  assert.equal(
    clearSight(point, eye, h, [{ extent: 3, heights: ridge }]),
    false,
  );
  assert.ok(clearSight(point, eye, h, [{ extent: 3, heights: h }]));
});

test("outer forest crosses the model boundary and thins before the distant terrain", () => {
  assert.equal(forestDensity(Math.SQRT2 - 0.02), 1);
  assert.ok(forestDensity(1.6) > forestDensity(2));
  assert.ok(forestDensity(2) > forestDensity(2.4));
  assert.equal(forestDensity(2.6), 0);
  const heights = new Float32Array((divisions + 1) ** 2).fill(2100);
  const geo = sector(
    { extent: 1, heights },
    { extent: 3, heights },
    0,
    2000,
    0.001,
  );
  const n = 128;
  const cover = new Uint8Array(n * n).fill(1);
  for (let row = 0; row < n; row++) cover.fill(2, row * n, row * n + n / 2);
  const pixels = new Uint8ClampedArray(n * n * 4);
  const forest = outerForest([geo], cover, pixels, 3, 2000, 0.001)!;
  const { count, instanceMatrix } = forest.mesh;
  assert.ok(count > 0 && count <= 24000);
  const m = instanceMatrix.array;
  let near = 0,
    far = 0;
  for (let i = 0; i < count; i++) {
    const x = m[16 * i + 12],
      y = m[16 * i + 13];
    assert.ok(x > 0 && y <= -1);
    assert.ok(Math.abs(m[16 * i + 14] - 0.1) < 1e-6);
    if (y > -1.04) near++;
    if (y < -1.6) far++;
  }
  assert.ok(near > 0 && far > 0);
  forest.update(2, false);
  assert.equal(forest.mesh.visible, false);
  assert.equal(m[10] * 2, m[0]);
  forest.update(1, true);
  assert.equal(m[10], m[0]);
  assert.equal(forest.mesh.visible, true);
  assert.equal(outerForest([geo], cover, pixels, 3, 2000, 0.0002), undefined);
  forest.dispose();
  geo.dispose();
});

test("route ink keeps clipped strokes on their side of the image", () => {
  const width = 32, height = 24;
  const data = new Uint8ClampedArray(width * height * 4);
  const p = width * 12;
  data.set([255, 236, 54, 255], 4 * p);
  data.set([41, 22, 0, 255], 4 * (p + 16));
  const { active } = routeField({ data, width, height });
  assert.ok(active.includes(p));
  assert.ok(active.includes(p + 2));
  assert.ok(active.every((index) => index % width < 8));
});

test("route ink respects transparent gaps and partial GPS coverage", () => {
  const width = 48, height = 12;
  const data = new Uint8ClampedArray(width * height * 4);
  const p = width * 6;
  data.set([255, 236, 54, 128], 4 * (p + 8));
  data.set([255, 236, 54, 0], 4 * (p + 24));
  data.set([255, 236, 54, 255], 4 * (p + 40));
  const { active, distance, stride, pad } = routeField({ data, width, height });
  const row = (6 + pad) * stride + pad;
  assert.ok(Math.abs(distance[row + 8]) < 0.01);
  assert.ok(distance[row + 40] < 0);
  assert.ok(!active.includes(p + 24));
});

test("regional smoothing preserves short tracks, endpoints and sharp bends", () => {
  const points: [number, number][] = [[0, 0], [0.15, 0], [0.15, 0], [0.16, 0.002], [0.17, 0], [0.3, 0], [0.3, 0.2]];
  assert.equal(smoothRegionalTrack(points, 8_000), points);
  const line = smoothRegionalTrack(points, 150_000);
  assert.deepEqual(line[0], points[0]);
  assert.deepEqual(line.at(-1), points.at(-1));
  assert.ok(line[3][1] < points[3][1]);
  assert.deepEqual(line[2], line[1]);
  line.forEach(([x, y], i) => {
    assert.ok(Math.hypot(x - points[i][0], y - points[i][1]) * 75_000 <= 40.001);
  });
});

test("regional ink smooths screen-space ripples without joining nearby tracks", () => {
  const width = 160, height = 64;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let x = 10; x < 150; x++) {
    for (const y of [23 + Math.round(2 * Math.sin(x * 0.48)), 44]) {
      for (let offset = -2; offset <= 2; offset++) {
        data.set([255, 236, 54, 255], 4 * ((y + offset) * width + x));
      }
    }
  }
  const mask = { data, width, height };
  const regional = routeField(mask, 140_000);
  const local = routeField(mask, 8_000);
  function edgeVariation({ distance, stride, pad }: typeof regional) {
    const start = (20 + pad) * stride + pad + 25;
    const samples = distance.slice(start, start + 110);
    return Math.max(...samples) - Math.min(...samples);
  }
  assert.ok(edgeVariation(regional) < edgeVariation(local) / 3);
  const pixels = routePixels(regional, treatments["AI Diorama"][0]);
  const alpha = (x: number, y: number) => pixels[4 * (y * width + x) + 3];
  for (let x = 25; x < 135; x++) {
    assert.equal(alpha(x, 23), 255);
    assert.equal(alpha(x, 33), 0);
    assert.equal(alpha(x, 44), 255);
  }
});

test("glossy route edges ignore rim rounding and smooth subpixel steps", () => {
  const width = 48, height = 32;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let x = 3; x < width - 3; x++) {
    for (let y = 14; y <= 18; y++) data.set([255, 236, 54, 255], 4 * (y * width + x));
  }
  const render = () => routePixels(routeField({ data, width, height }), treatments["AI Diorama"][0]);
  const clean = render();
  data.set([42, 23, 0, 191], 4 * (11 * width + 24));
  assert.deepEqual(render(), clean);
  // An extra quarter-covered edge pixel should affect the outline only slightly.
  data.set([95, 78, 20, 255], 4 * (13 * width + 24));
  const stepped = render();
  const alpha = 4 * (12 * width + 24) + 3;
  assert.ok(stepped[alpha] >= clean[alpha]);
  assert.ok(stepped[alpha] - clean[alpha] < 40);
});

test("Perspective markers combine close endpoints and respect clipping and visibility", () => {
  const finish: Finish = {
    title: "", subtitle: "", stats: "", placement: "Auto", line: 0,
    showRoute: true, showMarkers: true,
  };
  const dots = endpointDots(finish, [[0.2, 0.3], [0.21, 0.3]], 1000, 1200);
  assert.deepEqual(dots.map(d => [d.cx, d.cy, d.fill]), [
    [200, 360, "#c9a227"], [200, 360, "#2f9e44"],
  ]);
  assert.equal(endpointDots(finish, [null, [0.7, 0.4]], 1000, 1200)[0].fill, "#111111");
  assert.deepEqual(endpointDots(finish, [null, null], 1000, 1200), []);
  assert.deepEqual(endpointDots(finish, undefined, 1000, 1200), []);
  assert.deepEqual(endpointDots({ ...finish, showRoute: false }, [[0, 0], [1, 1]], 1000, 1200), []);
});
