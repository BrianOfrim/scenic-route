import assert from "node:assert/strict";
import { test } from "node:test";
import { FEATURE_CATALOG, DEFAULT_FEATURE_IDS } from "../featureCatalog";
import { FEATURE_CATALOG as API_CATALOG } from "../../../../api/src/osm/catalog";
import { drawGpsTrack, drawSchematicScene, renderSchematic, schematicLayersFromFeatureIds } from "./renderSchematic";

import { overlayTitleArea, backgroundMap, paintTrack, type BackgroundScene } from "./background";
import { projectorForBbox } from "./mapFrame";

test("geography catalogs agree and all geography is enabled for new posters", () => {
  const geography = FEATURE_CATALOG.filter((item) => item.group === "geography");
  assert.deepEqual(geography.map((item) => item.id), API_CATALOG.filter((item) => item.group === "geography").map((item) => item.id));
  for (const item of geography) assert.ok(DEFAULT_FEATURE_IDS.includes(item.id));
});

test("a route break starts a new stroke even after track sampling", () => {
  const moves: number[] = [];
  const ctx = new Proxy({}, {
    get: (_target, key) => key === "moveTo" ? (x: number) => { moves.push(x); } : () => {},
    set: () => true,
  }) as CanvasRenderingContext2D;
  const latlng = Array.from({ length: 2002 }, (_, i) => [0, i < 1001 ? i / 1000 : 10 + (i - 1001) / 1000] as [number, number]);
  drawSchematicScene(ctx, { latlng, routeBreaks: [1001], layers: { route: true, labels: false, routeMarkers: false } },
    (lng, lat) => [lng, lat], { width: 100, height: 100, northArrow: false });
  assert.deepEqual(moves, [0, 10]);
});

test("land cover adds no category fills while selected shoreline layers retain their lines", () => {
  const ids = ["urban", "wetlands", "vegetation", "beaches", "coastline", "rock", "cliffs", "glaciers"];
  for (const id of ids) {
    const strokes = ["coastline", "cliffs"].includes(id);
    const points = [[0, 0], [1, 0], [1, 1], [0, 0]];
    const ways = { [id]: { features: [{ geometry: strokes
      ? { type: "LineString" as const, coordinates: points }
      : { type: "Polygon" as const, coordinates: [points] } }] } };
    for (const enabled of [true, false]) {
      let paints = 0;
      const ctx = new Proxy({}, {
        get: (_target, key) => key === "fill" || key === "stroke" ? () => { paints++; } : () => {},
        set: () => true,
      }) as CanvasRenderingContext2D;
      drawSchematicScene(ctx, {
        latlng: [], ways,
        layers: { ...schematicLayersFromFeatureIds(enabled ? [id] : [], false), route: false, labels: false },
      }, (lng, lat) => [lng, lat], { width: 100, height: 100, northArrow: false });
      assert.equal(paints, enabled && strokes ? 1 : 0, `${id}: ${enabled}`);
    }
  }
});

test("a custom polygon clips background geography and leaves the route outside the clip", () => {
  const ways = {
    roads: { features: [{ geometry: { type: "LineString" as const, coordinates: [[0, 0], [2, 2]] } }] },
  };
  const layers = { ...schematicLayersFromFeatureIds(["major-roads"], false), labels: false };
  for (const points of [2, 3] as const) {
    let clips = 0;
    let clipped = false;
    let strokesWhileClipped = 0;
    let strokesAfterClip = 0;
    const ctx = new Proxy({}, {
      get: (_target, key) => {
        if (key === "clip") return () => { clips++; clipped = true; };
        if (key === "restore") return () => { clipped = false; };
        if (key === "stroke") return () => { if (clipped) strokesWhileClipped++; else strokesAfterClip++; };
        return () => {};
      },
      set: () => true,
    }) as CanvasRenderingContext2D;
    drawSchematicScene(ctx, {
      latlng: [[0, 0], [1, 1]],
      ways,
      layers,
      clipPolygon: (points === 3 ? [[0, 0], [1, 0], [0, 1]] : [[0, 0], [1, 0]]) as [number, number][],
    }, (lng, lat) => [lng, lat], { width: 100, height: 100, northArrow: false });
    assert.equal(clips, points >= 3 ? 1 : 0);
    assert.equal(strokesWhileClipped, points >= 3 ? 1 : 0, "roads stay inside the clip");
    assert.ok(strokesAfterClip >= 1, "the route is drawn after the clip is lifted");
  }
});

test("retained lakes and rivers can each be hidden independently", () => {
  const ways = {
    water: { features: [{ geometry: { type: "Polygon" as const, coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] } }] },
    riverAreas: { features: [{ geometry: { type: "Polygon" as const, coordinates: [[[1, 0], [2, 0], [2, 1], [1, 0]]] } }] },
    waterways: { features: [{ geometry: { type: "LineString" as const, coordinates: [[0, 0], [1, 1]] } }] },
  };
  for (const ids of [[], ["lakes"], ["rivers"], ["lakes", "rivers"]]) {
    let fills = 0;
    let strokes = 0;
    const ctx = new Proxy({}, {
      get: (_target, key) => key === "fill" ? () => { fills++; } : key === "stroke" ? () => { strokes++; } : () => {},
      set: () => true,
    }) as CanvasRenderingContext2D;
    drawSchematicScene(ctx, {
      latlng: [], ways,
      layers: { ...schematicLayersFromFeatureIds(ids, false), labels: false },
    }, (lng, lat) => [lng, lat], { width: 100, height: 100 });
    assert.equal(fills, Number(ids.includes("lakes")) + Number(ids.includes("rivers")));
    assert.equal(strokes, ids.includes("rivers") ? 1 : 0);
  }
});

test("schematic has one land fill and one opaque water fill, with no district or land-cover fills", () => {
  const polygon = { type: "Polygon" as const, coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] };
  const bucket = { features: [{ geometry: polygon }] };
  const ways = Object.fromEntries([
    "land", "urban", "vegetation", "rock", "beaches", "wetlands", "glaciers", "farmland",
    "cemeteries", "parks", "forest", "ocean", "water", "riverAreas",
  ].map(key => [key, bucket]));
  let fillStyle = "";
  const fills: string[] = [];
  const backgrounds: string[] = [];
  let outlines = 0;
  const ctx = new Proxy({}, {
    get: (_target, key) => {
      if (key === "fill") return () => { fills.push(fillStyle); };
      if (key === "fillRect") return () => { backgrounds.push(fillStyle); };
      if (key === "stroke") return () => { outlines++; };
      return () => {};
    },
    set: (_target, key, value) => { if (key === "fillStyle") fillStyle = String(value); return true; },
  }) as CanvasRenderingContext2D;
  drawSchematicScene(ctx, {
    latlng: [], ways,
    namedAreas: [{ name: "District", geometry: polygon }],
    layers: { route: false, labels: false },
  }, (lng, lat) => [lng, lat], { width: 100, height: 100, northArrow: false });
  assert.deepEqual(backgrounds, ["#f7f4ec"]);
  assert.deepEqual(fills, ["#f7f4ec", "#b7d2db", "#b7d2db", "#b7d2db"]);
  assert.equal(outlines, 1, "district location survives as an outline only");
});

test("exported schematic and route-only references retain every vertex, tight turn and gap", () => {
  const latlng = Array.from({ length: 4001 }, (_, i) => [0, i / 4000] as [number, number]);
  latlng[1] = [0.1, 0.00025]; // A tight excursion that fixed-count sampling would omit.
  const paths: number[][][] = [];
  for (const silhouette of [false, true]) {
    const vertices: number[][] = [];
    let moves = 0;
    const ctx = new Proxy({}, {
      get: (_target, key) => {
        if (key === "moveTo") return (x: number, y: number) => { moves++; vertices.push([x, y]); };
        if (key === "lineTo") return (x: number, y: number) => { vertices.push([x, y]); };
        return () => {};
      },
      set: () => true,
    }) as CanvasRenderingContext2D;
    const canvas = { getContext: () => ctx, toDataURL: () => "data:image/png;base64,test" } as unknown as HTMLCanvasElement;
    renderSchematic(canvas, {
      latlng, routeBreaks: [2001], bbox: [[-0.2, -0.2], [1.2, 0.2]],
      layers: { routeMarkers: false, labels: false }, silhouette,
    });
    assert.equal(vertices.length, latlng.length);
    assert.equal(moves, 2, "the route gap remains a separate stroke");
    assert.notEqual(vertices[1][1], vertices[0][1], "the tight excursion is preserved");
    paths.push(vertices);
  }
  assert.deepEqual(paths[0], paths[1], "both references use the same pixels without refitting the route");
});

test("route-only removes geography and labels but retains the requested endpoint positions", () => {
  const markerPositions: number[][] = [];
  let text = 0;
  const ctx = new Proxy({}, {
    get: (_target, key) => {
      if (key === "arc") return (x: number, y: number) => { markerPositions.push([x, y]); };
      if (key === "fillText") return () => { text++; };
      if (key === "clip") return () => { assert.fail("route-only must not clip to geography"); };
      return () => {};
    },
    set: () => true,
  }) as CanvasRenderingContext2D;
  drawSchematicScene(ctx, {
    latlng: [[1, 2], [3, 4]], silhouette: true, layers: { routeMarkers: "ends" },
    clipPolygon: [[0, 0], [1, 0], [0, 1]], pois: [{ name: "Decoy", lat: 2, lng: 3 }],
  }, (lng, lat) => [lng, lat], { width: 100, height: 100 });
  assert.deepEqual(markerPositions, [[2, 1], [4, 3]]);
  assert.equal(text, 0);
});

test("the satellite halo uses the same red track and width without connecting gaps", () => {
  const ctx = { lineWidth: 0, strokeStyle: "", lineJoin: "", lineCap: "",
    beginPath() {}, moveTo(x: number) { moves.push(x); }, lineTo() {},
    stroke() { strokes.push([this.strokeStyle, this.lineWidth]); },
  };
  const strokes: Array<[string, number]> = [];
  const moves: number[] = [];
  drawGpsTrack(ctx as unknown as CanvasRenderingContext2D, [[0, 0], [1, 1], [10, 10], [11, 11]], [], [2], 1, true);
  assert.deepEqual(strokes, [["#ffffff", 9], ["#ffffff", 9], ["#ff0000", 6], ["#ff0000", 6]]);
  assert.deepEqual(moves, [0, 10, 0, 10]);
});

test("background references omit the GPS layer and markers", () => {
  const map = backgroundMap({ bbox: [[0, 0], [1, 1]], aspectRatio: "3:4",
    latlng: [[0, 0], [1, 1]], layers: { route: true, routeMarkers: "ends", roads: true } });
  assert.deepEqual(map.latlng, []);
  assert.deepEqual(map.layers, { route: false, routeMarkers: false, labels: false, roads: true });
});

test("title placement prefers the open edge of the frame", () => {
  const frame: BackgroundScene = { bbox: [[0, 0], [1, 1]], aspectRatio: "1:1", latlng: [[0, 0], [0, 1]] };
  assert.equal(overlayTitleArea(frame), "top");
  assert.equal(overlayTitleArea({ ...frame, latlng: [[1, 0], [1, 1]] }), "bottom");
});

test("overlay uses the reference frame even at rounded model dimensions and respects gaps", () => {
  const scene: BackgroundScene = { bbox: [[-114, 51], [-113, 52]], aspectRatio: "2:3",
    latlng: [[51, -114], [51.1, -114], [51.8, -113], [52, -113]], routeBreaks: [2], layers: { routeMarkers: "ends" } };
  const calls: unknown[] = [];
  const ctx = new Proxy({ canvas: { width: 933, height: 1400 } }, {
    get: (target, key) => key === "canvas" ? target.canvas : (...args: number[]) => {
      if (["moveTo", "lineTo", "arc", "scale"].includes(String(key))) calls.push([key, ...args.slice(0, 2)]);
    },
  }) as unknown as CanvasRenderingContext2D;
  paintTrack(ctx, scene, "#ff0000", 5, false);
  const project = projectorForBbox(scene.bbox, 1024, 1536);
  const [a, b, c, d] = scene.latlng.map(([lat, lng]) => project(lng, lat));
  assert.deepEqual(calls, [["scale", 933 / 1024, 1400 / 1536],
    ["moveTo", ...a], ["lineTo", ...b], ["moveTo", ...c], ["lineTo", ...d], ["arc", ...a], ["arc", ...d]]);
});
