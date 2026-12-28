import { Vector3, MathUtils } from "three";
import {
  divisions,
  elevation,
  heightBeyond,
  type HeightLevel,
} from "./terrain";

export const compositions = [
  "Hero",
  "Dramatic",
  "Atlas",
  "Immersive",
  "Miniature",
  "Journey",
] as const;
type Composition = (typeof compositions)[number];
export type Shot = {
  position: Vector3;
  target: Vector3;
  bearing: number;
  tilt: number;
  visible: number;
  name: Composition;
};
export const fieldOfView = 35;
const tangent = Math.tan(MathUtils.degToRad(fieldOfView / 2));
const clamp = (v: number) => MathUtils.clamp(v, 0, 1);

// Sample by horizontal distance so dense GPS fixes don't dominate the score.
function samples(route: number[], height: number, breaks: Set<number>) {
  const points: Vector3[] = [];
  const lengths = [0];
  for (let i = 0; i < route.length; i += 3) {
    const p = new Vector3(route[i], route[i + 1], route[i + 2] * height);
    if (i)
      lengths.push(
        lengths.at(-1)! +
          (breaks.has(i)
            ? 0
            : Math.hypot(p.x - route[i - 3], p.y - route[i - 2])),
      );
    points.push(p);
  }
  let j = 1;
  const starts = new Set<number>();
  const spaced = Array.from({ length: 201 }, (_, i) => {
    const d = (lengths.at(-1)! * i) / 200;
    while (j < points.length - 1 && lengths[j] < d) {
      j++;
      if (breaks.has(j)) starts.add(i);
    }
    return points[j - 1]
      .clone()
      .lerp(
        points[j],
        (d - lengths[j - 1]) / (lengths[j] - lengths[j - 1] || 1),
      );
  });
  return { points, spaced, starts };
}

// Test the sightline against the same triangulated height field used for draping.
export function clearSight(
  p: Vector3,
  eye: Vector3,
  terrain: Float32Array,
  levels?: HeightLevel[],
) {
  const dx = eye.x - p.x,
    dy = eye.y - p.y,
    dz = eye.z - p.z;
  const step = 2 / (divisions * Math.max(Math.abs(dx), Math.abs(dy)));
  let stride = step;
  let index = 0;
  let inner: HeightLevel | undefined;
  for (let t = step / 2; t < 1; t += stride) {
    const x = p.x + t * dx,
      y = p.y + t * dy;
    const radius = Math.max(Math.abs(x), Math.abs(y));
    let ground;
    if (radius <= 1) ground = elevation(terrain, x, y);
    else {
      if (!levels?.length) break;
      inner ??= { extent: 1, heights: terrain };
      while (index < levels.length && radius > levels[index].extent)
        inner = levels[index++];
      if (index === levels.length) break;
      ground = heightBeyond(x, y, inner, levels[index]);
      stride = step * levels[index].extent;
    }
    if (ground > p.z + t * dz + 0.0004) return false;
  }
  return true;
}

export function scout(
  route: number[],
  heights: Float32Array,
  floor: number,
  height: number,
  aspect: number,
  levels?: HeightLevel[],
  breaks = new Set<number>(),
) {
  const terrain = heights.map((z) => z * height);
  const { points, spaced, starts } = samples(route, height, breaks);
  const journey = spaced[200].clone().sub(spaced[0]);
  if (journey.length() < 0.15) journey.copy(spaced[40]).sub(spaced[0]);
  journey.setZ(0).normalize();
  const landscape: Vector3[] = [];
  for (let j = 0; j <= divisions; j += 8)
    for (let i = 0; i <= divisions; i += 8) {
      const x = (2 * i) / divisions - 1,
        y = 1 - (2 * j) / divisions;
      landscape.push(new Vector3(x, y, terrain[j * (divisions + 1) + i]));
      if (Math.abs(x) === 1 && Math.abs(y) === 1)
        landscape.push(new Vector3(x, y, floor * height));
    }
  const sunDirection = new Vector3(-2, -1, 0);
  const choices: { shot: Shot; score: number }[] = [];
  for (let bearing = 0; bearing < 360; bearing += 10) {
    const b = MathUtils.degToRad(bearing);
    const right = new Vector3(Math.cos(b), -Math.sin(b), 0);
    const forward = new Vector3(Math.sin(b), Math.cos(b), 0);
    for (const tilt of [25, 35, 45, 55, 65, 75]) {
      const a = MathUtils.degToRad(tilt);
      const back = forward
        .clone()
        .multiplyScalar(-Math.sin(a))
        .setZ(Math.cos(a));
      const up = new Vector3().crossVectors(back, right);
      for (const framing of ["route", "wide", "tight"]) {
        // Solve the four perspective frustum constraints for the closest
        // camera that fits the subject, including depth toward the viewer.
        const fill =
          framing === "wide" ? 0.85 : framing === "tight" ? 0.95 : 0.79;
        const k = tangent * fill;
        let left = Infinity,
          bottom = Infinity,
          top = -Infinity,
          end = -Infinity;
        for (const p of framing === "wide" ? landscape : points) {
          const x = p.dot(right),
            y = p.dot(up),
            z = p.dot(back) * k;
          left = Math.min(left, x - z * aspect);
          end = Math.max(end, x + z * aspect);
          bottom = Math.min(bottom, y - z);
          top = Math.max(top, y + z);
        }
        const distance = Math.max(
          0.25,
          (end - left) / (2 * k * aspect),
          (top - bottom) / (2 * k),
        );
        const target = right
          .clone()
          .multiplyScalar((end + left) / 2)
          .addScaledVector(up, (top + bottom) / 2);
        const position = target.clone().addScaledVector(back, distance);
        if (
          Math.abs(position.x) <= 1 &&
          Math.abs(position.y) <= 1 &&
          position.z < elevation(terrain, position.x, position.y) + 0.05
        )
          continue;
        let xmin = Infinity,
          xmax = -Infinity,
          ymin = Infinity,
          ymax = -Infinity;
        let visible = 0,
          travel = 0,
          px = 0,
          py = 0,
          relief = 0;
        const cells = new Set<number>();
        for (const [index, p] of spaced.entries()) {
          const depth = (distance - p.dot(back)) * tangent;
          const x = (p.dot(right) - target.dot(right)) / (depth * aspect);
          const y = (p.dot(up) - target.dot(up)) / depth;
          xmin = Math.min(xmin, x);
          xmax = Math.max(xmax, x);
          ymin = Math.min(ymin, y);
          ymax = Math.max(ymax, y);
          if (index && !starts.has(index)) travel += Math.hypot((x - px) * aspect, y - py);
          cells.add(Math.floor((x + 1) * 24) + 64 * Math.floor((y + 1) * 24));
          px = x;
          py = y;
          relief += (Math.abs(p.z) * Math.sin(a)) / depth;
          if (
            Math.abs(x) <= 1 &&
            Math.abs(y) <= 1 &&
            clearSight(
              p,
              position,
              terrain,
              framing === "wide" ? undefined : levels,
            )
          )
            visible++;
        }
        const fraction = visible / spaced.length;
        const span = (xmax - xmin + ymax - ymin) / 4;
        const balance = 1 - Math.hypot(xmax + xmin, ymax + ymin) / 2;
        const legibility =
          clamp(cells.size / 120) * 0.6 + clamp(travel / 4) * 0.4;
        const light = clamp(0.5 + back.dot(sunDirection) * 0.2);
        // Intersect top-frame rays with the route plane. Prefer compositions
        // whose upper corners still have geographic coverage before the haze.
        let exposure = 0;
        if (levels?.length && framing !== "wide") {
          for (const side of [-1, 0, 1]) {
            const ray = back
              .clone()
              .negate()
              .addScaledVector(up, tangent)
              .addScaledVector(right, side * tangent * aspect);
            const reach = ray.z >= 0 ? Infinity : -position.z / ray.z;
            const radius = Number.isFinite(reach)
              ? position.clone().addScaledVector(ray, reach).length()
              : Infinity;
            exposure +=
              clamp(radius / levels[levels.length - 1].extent - 0.45) / 3;
          }
        }
        const quality =
          -0.085 * exposure +
          0.3 * fraction +
          0.2 * span +
          0.15 * clamp(relief / 30) +
          0.15 * legibility +
          0.1 * balance +
          0.05 * light +
          0.05 * clamp((1 - ymax) * 3);
        for (const name of compositions) {
          if (
            framing !==
            (name === "Miniature"
              ? "wide"
              : name === "Immersive"
                ? "tight"
                : "route")
          )
            continue;
          const ideal = {
            Hero: 45,
            Dramatic: 72,
            Atlas: 25,
            Immersive: 50,
            Miniature: 55,
            Journey: 60,
          }[name];
          const style = name === "Journey" ? forward.dot(journey) * 0.35 : 0;
          choices.push({
            shot: { position, target, bearing, tilt, visible: fraction, name },
            score:
              quality +
              style -
              0.9 * Math.max(0, 0.9 - fraction) -
              Math.abs(ideal - tilt) * (name === "Hero" ? 0.002 : 0.007),
          });
        }
      }
    }
  }
  const selected: Shot[] = [];
  for (const name of compositions) {
    let best: Shot | undefined,
      high = -Infinity;
    for (const { shot, score } of choices) {
      if (shot.name !== name) continue;
      let penalty = 0;
      for (const prev of selected) {
        const diff = Math.abs(prev.bearing - shot.bearing);
        const separation = Math.hypot(
          Math.min(diff, 360 - diff),
          prev.tilt - shot.tilt,
        );
        penalty = Math.max(penalty, 0.2 * clamp(1 - separation / 55));
      }
      if (score - penalty > high) {
        best = shot;
        high = score - penalty;
      }
    }
    if (best) selected.push(best);
  }
  return selected;
}
