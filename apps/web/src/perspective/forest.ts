import * as T from "three";
import { evergreenScale, firTaper, pine, parkTreeSite, treeLayer } from "./diorama";

// Use a circular falloff beyond the square's corners, so neither the join
// nor the far edge of the next terrain level becomes a visible tree line.
export function forestDensity(radius: number) {
  return 1 - T.MathUtils.smoothstep(radius, 1.4, 2.55);
}

// Sample the rendered triangles directly. A separate DEM lookup can put
// roots above or below the simplified mesh, especially on steep slopes.
export function outerForest(
  sectors: T.PlaneGeometry[],
  cover: Uint8Array,
  data: Uint8ClampedArray,
  extent: number,
  center: number,
  scale: number,
) {
  if (!evergreenScale((2 * extent) / scale)) return;
  const n = Math.sqrt(cover.length);
  const treeScale = evergreenScale(2 / scale);
  const capacity = 24000;
  const mesh = new T.InstancedMesh(
    pine(true),
    new T.MeshStandardMaterial({ flatShading: true }),
    capacity,
  );
  mesh.layers.set(treeLayer);
  mesh.name = "Outer forest";
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.count = 0;
  const matrix = new T.Matrix4(),
    color = new T.Color(),
    green = new T.Color(0x1f503d);
  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3();
  let seed = 7349;
  const random = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  let seen = 0;
  for (const geo of sectors) {
    const pos = geo.getAttribute("position"),
      indices = geo.getIndex()!;
    for (let i = 0; i < indices.count; i += 3) {
      a.fromBufferAttribute(pos, indices.getX(i));
      b.fromBufferAttribute(pos, indices.getX(i + 1)).sub(a);
      c.fromBufferAttribute(pos, indices.getX(i + 2)).sub(a);
      const density = forestDensity(Math.hypot(a.x, a.y));
      if (!density) continue;
      const area = Math.abs(b.x * c.y - b.y * c.x) * 0.5;
      // Match the central pass (38,080 candidates over four square units).
      const attempts = Math.floor(area * density * 9520 + random());
      for (let j = 0; j < attempts; j++) {
        const u = Math.sqrt(random()),
          v = random() * u;
        const x = a.x + b.x * (u - v) + c.x * v,
          y = a.y + b.y * (u - v) + c.y * v;
        const pixel =
          Math.floor(((1 - y / extent) * n) / 2) * n +
          Math.floor(((1 + x / extent) * n) / 2);
        if (cover[pixel] !== 1 || !parkTreeSite(cover, pixel, n)) continue;
        const z = a.z + b.z * (u - v) + c.z * v;
        const meters = z / scale + center;
        if (meters < 1) continue;
        // Reservoir sampling keeps all directions represented at the cap.
        const slot = seen < capacity ? seen : Math.floor(random() * (seen + 1));
        seen++;
        if (slot >= capacity) continue;
        const size = treeScale * firTaper(meters) * (0.62 + random() * 0.55);
        matrix.makeScale(size, size, size).setPosition(x, y, z);
        mesh.setMatrixAt(slot, matrix);
        const k = pixel * 4;
        color.setRGB(
          data[k] / 255,
          data[k + 1] / 255,
          data[k + 2] / 255,
          T.SRGBColorSpace,
        );
        mesh.setColorAt(
          slot,
          color.lerp(green, 0.65).multiplyScalar(0.75 + random() * 0.7),
        );
      }
    }
  }
  mesh.count = Math.min(seen, capacity);
  let previous = 1;
  return {
    mesh,
    update(height: number, visible: boolean) {
      mesh.visible = visible;
      if (previous === height) return;
      // The parent scales the terrain vertically. Undo that stretch only
      // on the crowns, keeping the roots attached to their triangles.
      const m = mesh.instanceMatrix.array;
      for (let i = 0; i < mesh.count; i++) m[i * 16 + 10] = m[i * 16] / height;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      previous = height;
    },
    dispose() {
      mesh.geometry.dispose();
      mesh.material.dispose();
      mesh.dispose();
    },
  };
}
