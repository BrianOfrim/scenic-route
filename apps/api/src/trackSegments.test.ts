import assert from "node:assert/strict";
import { test } from "node:test";
import { filterGpsSpikes, remapTrackBreaks, stitchTrackSegments, trackDistanceWithBreaks } from "./trackSegments";

const point = (lat: number, lng: number, time: Date | null = null) => ({ lat, lng, time });

test("untimed segments are reversed and reordered only when endpoints meet", () => {
  const segments = [
    [point(0, 0), point(0, .001)],
    [point(0, .003), point(0, .002)],
    [point(0, .1), point(0, .101)],
    [point(0, .002), point(0, .001)],
  ];
  const result = stitchTrackSegments(segments);
  assert.deepEqual(result.points.map((p) => p.lng), [0, .001, .001, .002, .002, .003, .1, .101]);
  assert.deepEqual(result.breaks, [6]);
  const coords = result.points.map((p) => [p.lat, p.lng] as [number, number]);
  assert.ok(trackDistanceWithBreaks(coords, result.breaks) < 500);
  assert.deepEqual(remapTrackBreaks(result.breaks, [0, 2, 4, 5, 6, 7]), [4]);
});

test("timed segments retain recording order and leave distant gaps disconnected", () => {
  const result = stitchTrackSegments([
    [point(0, 0, new Date(0)), point(0, .001, new Date(1000))],
    [point(0, .1, new Date(2000)), point(0, .101, new Date(3000))],
  ]);
  assert.deepEqual(result.breaks, [2]);
  assert.deepEqual(result.points.map((p) => p.lng), [0, .001, .1, .101]);
});

test("an untimed track can begin with a middle segment in the file", () => {
  const result = stitchTrackSegments([
    [point(0, .001), point(0, .002)],
    [point(0, .002), point(0, .003)],
    [point(0, 0), point(0, .001)],
  ]);
  assert.deepEqual(result.breaks, []);
  const coords = result.points.map((p) => [p.lat, p.lng] as [number, number]);
  assert.ok(trackDistanceWithBreaks(coords, result.breaks) < 500);
  assert.deepEqual(result.points.map((p) => p.lng).sort((a, b) => a - b), [0, .001, .001, .002, .002, .003]);
});

test("GPS filtering requires a timed, isolated return inside one segment", () => {
  const points: [number, number][] = [[0, 0], [0, 0.1], [0, 0.0003]];
  for (const time of [null, [], [0, 1], [0, 0, 1], [2, 1, 0], [0, 600, 1200]]) {
    assert.equal(filterGpsSpikes(points, time, []), points);
  }
  for (const breaks of [[1], [2]]) assert.equal(filterGpsSpikes(points, [0, 1, 2], breaks), points);
  const sustained: [number, number][] = [[0, 0], [0, 0.1], [0, 0.2]];
  assert.equal(filterGpsSpikes(sustained, [0, 1, 2], []), sustained);
  const filtered = filterGpsSpikes(points, [0, 1, 3], []);
  assert.ok(Math.abs(filtered[1][1] - 0.0001) < 1e-10);
  assert.equal(points[1][1], 0.1);
});

test("GPS filtering interpolates across the antimeridian and handles repeated spikes", () => {
  const points: [number, number][] = [[0, 179.9999], [1, 179], [0, -179.9999], [1, -179], [0, -179.9997]];
  const filtered = filterGpsSpikes(points, [0, 1, 2, 3, 4], []);
  assert.ok(trackDistanceWithBreaks(filtered) < 45);
  assert.deepEqual(filtered.map(p => p[0]), [0, 0, 0, 0, 0]);
});
