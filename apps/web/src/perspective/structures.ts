import { facadeColour, roofColour, finishBuildings } from "./architecture";
import * as T from "three";
import { elevation } from "./terrain";
import type { Structure } from "./parks";
import type { Layers } from "./nature";

const roofs = [0x746961, 0x706e68, 0x62696b, 0x8b7363, 0x867c71].map(
  (c) => new T.Color(c),
);
const flatRoofs = [0x877e72, 0x706d67, 0x999182, 0x7d7970, 0x757779].map(
  (c) => new T.Color(c),
);

const cap = new T.Color(0xaaa397);
const brick = new T.Color(0x894f39);
const concrete = new T.Color(0x94887c);
const deck = new T.Color(0xb5ad99);

// One indexed mesh per layer. Each vertex stores a terrain anchor and a
// physical offset so increasing terrain height never stretches a building.
function batch(
  kind: Structure["kind"],
  items: Structure[],
  h: Float32Array,
  center: number,
  scale: number,
  photo?: ImageData,
) {
  const detail: number[] = [];
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  const anchors: number[] = [],
    offsets: number[] = [];
  function vertex(p: T.Vector2, z: number, offset: number, color: T.Color) {
    positions.push(p.x, p.y, z + offset);
    anchors.push(z);
    offsets.push(offset);
    colors.push(color.r, color.g, color.b);
  }
  const bridge = kind === "bridges";
  for (const item of items) {
    if (item.kind !== kind) continue;
    const outer = item.rings[0];
    if (
      outer.length < 3 ||
      outer.some(([x, y]) => Math.max(Math.abs(x), Math.abs(y)) > 1)
    )
      continue;
    const rings = item.rings.map((r) => r.map(([x, y]) => new T.Vector2(x, y)));
    const area = Math.abs(T.ShapeUtils.area(rings[0])) / (scale * scale);
    if (area < (bridge ? 1 : 15)) continue;
    const faces = T.ShapeUtils.triangulateShape(rings[0], rings.slice(1));
    if (!faces.length) continue;
    const points = rings.flat();
    const ground = points.map((p) => (elevation(h, p.x, p.y) - center) * scale);
    const high = Math.max(...ground),
      low = Math.min(...ground);
    const first = anchors.length;
    const palette = area > 600 ? flatRoofs : roofs;
    const seed = Math.abs(
      Math.imul(Math.round(outer[0][0] * 1e6), 73856093) ^
        Math.imul(Math.round(outer[0][1] * 1e6), 19349663),
    );
    const fallback = palette[seed % palette.length];
    const roof = bridge
      ? deck
      : photo
        ? roofColour(photo, points, faces, fallback)
        : fallback;
    const commercial = area > 600 || item.height > 12;
    const style = commercial ? 2 : (seed >> 3) & 1;
    const wall = bridge ? concrete : facadeColour(item.colour, style, seed);
    // Keep the ridge at the mapped height, lowering the eaves within it.
    const pitched =
      !bridge &&
      !item.base &&
      item.height <= 10 &&
      area < 320 &&
      points.length === 4 &&
      points.every((p, i) => {
        const a = points[(i + 1) % 4].clone().sub(p).normalize();
        const b = points[(i + 3) % 4].clone().sub(p).normalize();
        return Math.abs(a.dot(b)) < 0.18;
      });
    const axis = new T.Vector2();
    const edge = new T.Vector2();
    for (let j = 0; j < rings[0].length; j++) {
      edge.subVectors(rings[0][(j + 1) % rings[0].length], rings[0][j]);
      if (edge.lengthSq() > axis.lengthSq()) axis.copy(edge);
    }
    axis.normalize();
    const roofVertex = (p: T.Vector2, groundZ: number, offset: number) => {
      vertex(p, groundZ, offset, roof);
      if (!bridge) {
        edge.subVectors(p, points[0]);
        detail.push(
          axis.dot(edge) / scale,
          axis.cross(edge) / scale,
          pitched || (!commercial && area < 320) ? -1 : area > 600 ? -3 : -2,
          0,
        );
      }
    };
    const eaves =
      (item.height - (pitched ? Math.min(2, item.height * 0.3) : 0)) * scale;
    for (let i = 0; i < points.length; i++) {
      roofVertex(points[i], bridge ? ground[i] : high, eaves);
    }
    if (pitched) {
      const k =
        points[0].distanceToSquared(points[1]) <
        points[1].distanceToSquared(points[2])
          ? 0
          : 1;
      const midpoint = (i: number) =>
        points[i].clone().lerp(points[(i + 1) % 4], 0.5);
      const a = midpoint(k),
        b = midpoint(k + 2);
      roofVertex(
        a.clone().lerp(b, seed % 2 ? 0 : 0.2),
        high,
        item.height * scale,
      );
      roofVertex(
        b.clone().lerp(a, seed % 2 ? 0 : 0.2),
        high,
        item.height * scale,
      );
      const [u, v, w, x] = [0, 1, 2, 3].map((i) => first + ((i + k) % 4));
      const m = first + 4,
        n = first + 5;
      indices.push(u, v, m, v, w, n, n, m, v, w, x, n, x, u, m, m, n, x);
    } else {
      for (const [a, b, c] of faces)
        indices.push(first + a, first + b, first + c);
    }
    // Add a small chimney on a subset of houses. The incenter of the
    // widest roof triangle gives clearance from the edge even on L shapes.
    if (
      !bridge &&
      !commercial &&
      !item.base &&
      area > 55 &&
      area < 320 &&
      seed % 3 === 0
    ) {
      let radius = 0;
      const origin = new T.Vector2();
      for (const [i, j, k] of faces) {
        const a = points[i],
          b = points[j],
          c = points[k];
        const u = b.distanceTo(c),
          v = c.distanceTo(a),
          w = a.distanceTo(b);
        const perimeter = u + v + w;
        const r =
          Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) /
          perimeter;
        if (r > radius) {
          radius = r;
          origin
            .copy(a)
            .multiplyScalar(u)
            .addScaledVector(b, v)
            .addScaledVector(c, w)
            .divideScalar(perimeter);
        }
      }
      if (radius > scale * 0.7) {
        const base = anchors.length;
        const side = new T.Vector2(-axis.y, axis.x);
        for (const [x, y] of [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ]) {
          const p = origin
            .clone()
            .addScaledVector(axis, x * scale * 0.49)
            .addScaledVector(side, y * scale * 0.34);
          vertex(p, high, (item.height + 0.82) * scale, brick);
          vertex(p, high, eaves, brick);
          detail.push(0, 0, -2, 0, 0, 0, -2, 0);
        }
        for (let i = 0; i < 4; i++) {
          const a = base + 2 * i,
            b = base + 2 * ((i + 1) % 4);
          indices.push(a, a + 1, b, b, a + 1, b + 1);
        }
        indices.push(base, base + 2, base + 4, base, base + 4, base + 6);
      }
    }
    const wallHeight = eaves / scale - item.base;
    const floors = Math.max(
      1,
      Math.round(wallHeight / (commercial ? 3.75 : 3.25)),
    );
    let index = 0;
    for (const ring of rings) {
      // One extra column at the seam keeps the last wall from wrapping
      // all the way back through the preceding window bays.
      let bay = 0;
      const start = anchors.length;
      for (let j = 0; j <= ring.length; j++) {
        const p = ring[j % ring.length];
        const color = wall;
        const pointIndex = index + (j % ring.length);
        if (!bridge) {
          const door = !item.base && ring === rings[0] ? 1 : 0;
          detail.push(
            bay,
            floors,
            style,
            door,
            bay,
            item.base ? 0 : -floors / wallHeight,
            style,
            door,
          );
        }
        vertex(p, bridge ? ground[pointIndex] : high, eaves, color);
        vertex(
          p,
          bridge ? ground[pointIndex] : item.base ? high : low,
          (item.base || -1) * scale,
          color,
        );
        if (j === ring.length) break;
        bay += Math.max(
          1,
          Math.round(
            p.distanceTo(ring[(j + 1) % ring.length]) /
              (scale * (commercial ? 3.25 : 3.8)),
          ),
        );
        const a = start + 2 * j,
          b = a + 2;
        indices.push(a, a + 1, b, b, a + 1, b + 1);
      }
      if (!bridge && commercial && area > 600) {
        // A shallow parapet catches the light and casts a thin roof shadow.
        const rim = anchors.length;
        for (const p of ring) {
          vertex(p, high, eaves + 0.42 * scale, cap);
          vertex(p, high, eaves, cap);
          detail.push(0, 0, -2, 0, 0, 0, -2, 0);
        }
        for (let j = 0; j < ring.length; j++) {
          const a = rim + 2 * j,
            b = rim + 2 * ((j + 1) % ring.length);
          indices.push(a, a + 1, b, b, a + 1, b + 1);
        }
      }
      index += ring.length;
    }
  }
  if (!indices.length) return;
  const geo = new T.BufferGeometry();
  const position = new T.Float32BufferAttribute(positions, 3);
  geo.setAttribute("position", position);
  geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  const mesh = new T.Mesh(
    geo,
    new T.MeshStandardMaterial({
      flatShading: true,
      vertexColors: true,
      side: T.DoubleSide,
      roughness: 1,
    }),
  );
  if (!bridge) {
    geo.setAttribute("surfaceDetail", new T.Float32BufferAttribute(detail, 4));
    finishBuildings(mesh.material);
  }
  mesh.name = kind;
  mesh.castShadow = mesh.receiveShadow = true;
  let last = 1;
  return {
    mesh,
    update(height: number, visible: boolean) {
      mesh.visible = visible;
      if (last === height) return;
      last = height;
      for (let i = 0; i < anchors.length; i++)
        position.setZ(i, anchors[i] * height + offsets[i]);
      position.needsUpdate = true;
      geo.computeBoundingSphere();
    },
  };
}

export function makeStructures(
  group: T.Group,
  items: Structure[],
  h: Float32Array,
  center: number,
  scale: number,
  photo?: ImageData,
) {
  const buildings = batch("buildings", items, h, center, scale, photo);
  const bridges = batch("bridges", items, h, center, scale);
  if (buildings) group.add(buildings.mesh);
  if (bridges) group.add(bridges.mesh);
  return {
    buildings,
    bridges,
    update(height: number, layers: Layers) {
      buildings?.update(height, layers.buildings);
      bridges?.update(height, layers.bridges);
    },
  };
}
