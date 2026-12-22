import { test } from "node:test";
import assert from "node:assert/strict";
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
  assert.ok(f.meters > 3100 && f.meters < 3200);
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
