import { makeStructures } from "./structures";
import { PARK, BLOCKED, type ParkMap } from "./parks";
import { landscapeMaterial, masks, type Layers } from "./nature";
import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { elevation, imageSize, type Point } from "./terrain";

// Tint a copy of the same imagery used by Alpine. Preserve the fine detail of
// roads and rock faces while lifting dark greens and cool bodies of water.
export function paint(
  source: HTMLCanvasElement,
  heights: Float32Array,
  water?: Uint8Array,
) {
  const canvas = document.createElement("canvas");
  const n = (canvas.width = canvas.height = imageSize);
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(source, 0, 0, n, n);
  const image = ctx.getImageData(0, 0, n, n);
  const data = image.data;
  const { cover, pixels, available } = masks(data, n, heights, water);
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i],
      g = data[i + 1],
      b = data[i + 2];
    const light = (r + 2 * g + b) / 4;
    const green = Math.min(g - r, g - b);
    // Keep the actual color of the terrain. Only lift shadows and give
    // existing foliage and blue water a slightly richer tone.
    const lift = 17 * (1 - light / 255);
    const foliage = T.MathUtils.clamp(green / 12, 0, 1);
    const blue = T.MathUtils.clamp(Math.min(b - r, g - r) / 22, 0, 1);
    data[i] = r + lift * 0.86;
    data[i + 1] = g + lift + 9 * foliage + 32 * blue;
    data[i + 2] = b + lift * 0.82 + 5 * foliage + 30 * blue;
  }
  ctx.putImageData(image, 0, 0);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  return { texture, cover, n, data, pixels, available };
}

// The edge follows the cut through the relief. Curved grain runs continuously
// around each corner and the close-set bands suggest laminated wood.
function woodGrain() {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#a37b5a";
  ctx.fillRect(0, 0, 1024, 512);
  for (let y = -24; y < 536; y += 2) {
    ctx.strokeStyle =
      y % 32 === 0
        ? "#70391866"
        : y % 32 === 2
          ? "#ffd49d66"
          : "rgba(96,41,6," + (0.09 + 0.08 * Math.sin(y * 17)) + ")";
    ctx.lineWidth = y % 32 === 0 ? 3 : 1.5;
    ctx.beginPath();
    for (let x = 0; x <= 1024; x += 4) {
      const a = (x * Math.PI) / 512;
      ctx.lineTo(
        x,
        y +
          7 * Math.sin(a + y * 0.01) +
          3 * Math.sin(3 * a - y * 0.013) +
          1.4 * Math.sin(7 * a + y * 0.02),
      );
    }
    ctx.stroke();
  }
  const texture = new T.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

// Dimensions in metres before individual variation. Preserve the cap on
// how much of a small frame one tree can fill.
export const firHeight = 18;
export const crownWidth = 5.7;
export function evergreenScale(widthMeters: number) {
  if (widthMeters > 10_000) return 0;
  return Math.min(2 / widthMeters, 2 / 1250);
}

// Approximate the transition to exposed upper slopes in the Rockies.
// Always use the underlying DEM, independent of the terrain height slider.
export function firTaper(meters: number) {
  return 1 - 0.45 * T.MathUtils.smoothstep(meters, 2100, 2500);
}

export function pine(distant = false) {
  const tiers = [0, 1, 2].map((i) =>
    new T.ConeGeometry(
      crownWidth * (0.5 - i * 0.1),
      // The simplified outer trees extend to the ground without a trunk mesh.
      firHeight * (distant && i === 0 ? 0.67 : 0.53),
      distant ? 5 : 8,
      1,
      true,
    )
      .rotateX(Math.PI / 2)
      .translate(0, 0, firHeight * (0.335 + i * 0.2)),
  );
  const geo = mergeGeometries(tiers);
  tiers.forEach((g) => g.dispose());
  return geo;
}

// Leave the route unobstructed by the miniature scenery, including on
// switchbacks and between sparsely sampled GPS fixes.
function clearing(track: Point[], n: number, scale: number, breaks: number[]) {
  const c = document.createElement("canvas");
  c.width = c.height = n;
  const ctx = c.getContext("2d")!;
  ctx.lineWidth = Math.min(0.026, 16 * scale) * n;
  ctx.lineJoin = ctx.lineCap = "round";
  const starts = new Set(breaks);
  track.forEach(([x, y], index) => {
    ctx[starts.has(index) ? "moveTo" : "lineTo"](
      ((1 + x) * n) / 2,
      ((1 - y) * n) / 2,
    );
  });
  ctx.stroke();
  return ctx.getImageData(0, 0, n, n).data;
}

export function parkTreeSite(cover: Uint8Array, i: number, n: number) {
  if (cover[i] !== 1 && cover[i] !== 3) return false;
  let trees = 0;
  for (let dy = -2; dy <= 2; dy++)
    for (let dx = -2; dx <= 2; dx++) {
      const sample = cover[i + dy * n + dx];
      if (sample === 2) return false;
      if (sample === 1) trees++;
    }
  return trees >= 5;
}

export function makeDiorama(
  source: HTMLCanvasElement,
  track: Point[],
  heights: Float32Array,
  center: number,
  scale: number,
  floor: number,
  parkMap?: ParkMap,
  breaks: number[] = [],
) {
  const { texture, cover, n, data, pixels, available } = paint(
    source,
    heights,
    parkMap?.water,
  );
  const zones = parkMap?.zones;
  // Clear the generated canopy as well as the individual trees on roofs.
  if (zones)
    for (let i = 0; i < zones.length; i++) {
      if (zones[i] === BLOCKED) pixels[i * 4 + 1] = 0;
    }
  const wood = woodGrain();
  const landscape = landscapeMaterial(texture, pixels, n, 2 / scale);
  const group = new T.Group();
  const treeScale = evergreenScale(2 / scale);
  const local = treeScale > 0 ? addDetails(treeScale) : undefined;

  const structures =
    parkMap &&
    makeStructures(
      group,
      parkMap.structures,
      heights,
      center,
      scale,
      parkMap.structures.length
        ? source
            .getContext("2d")!
            .getImageData(0, 0, source.width, source.height)
        : undefined,
    );

  function addDetails(treeScale: number) {
    const clear = clearing(track, n, scale, breaks);
    // A stable seed keeps the same miniature forest across camera and style changes.
    let seed = 3187;
    const random = () =>
      (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
    // Halving crown diameter quarters the footprint. Increase the tree
    // budget and cluster count together, leaving the other assets alone.
    const capacity = 3200;
    const density = 4;
    const treeCapacity = capacity * density;
    function instances(
      geo: T.BufferGeometry,
      color = 0xffffff,
      limit = capacity,
    ) {
      const mesh = new T.InstancedMesh(
        geo,
        new T.MeshStandardMaterial({ color, flatShading: true }),
        limit,
      );
      mesh.count = 0;
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
      return mesh;
    }
    const firs = instances(pine(), 0xffffff, treeCapacity);
    const trunks = instances(
      new T.CylinderGeometry(0.18, 0.27, 7, 5, 1, true).rotateX(Math.PI / 2),
      0x75452d,
      treeCapacity,
    );
    firs.layers.set(treeLayer);
    trunks.layers.set(treeLayer);
    const matrix = new T.Matrix4();
    const tint = new T.Color();
    const pineGreen = new T.Color(0x1f503d);
    const anchors: {
      mesh: T.InstancedMesh;
      index: number;
      z: number;
    }[] = [];
    const heightAt = (x: number, y: number) =>
      (elevation(heights, x, y) - center) * scale;
    function plant(
      mesh: T.InstancedMesh,
      x: number,
      y: number,
      z: number,
      size: number,
      color?: T.Color,
    ) {
      const index = mesh.count++;
      matrix.makeScale(size, size, size).setPosition(x, y, z);
      mesh.setMatrixAt(index, matrix);
      if (color) mesh.setColorAt(index, color);
      anchors.push({ mesh, index, z });
    }
    // Check an area roughly the size of the tree crown, so an isolated green
    // pixel at a shoreline or on a roof cannot seed an entire tree.
    function wooded(i: number) {
      if (cover[i] !== 1) return false;
      let neighbors = 0;
      for (let dy = -8; dy <= 8; dy += 4)
        for (let dx = -8; dx <= 8; dx += 4) {
          const col = (i % n) + dx;
          if (col < 0 || col >= n) continue;
          const sample = cover[i + dy * n + dx];
          if (sample === 2) return false;
          if (sample === 1) neighbors++;
        }
      return neighbors >= 10;
    }
    // Keep overlapping clusters and the park pass from stacking trunks.
    const cells = Math.ceil(2 / (treeScale * 3));
    const occupied = new Set<number>();
    function placeTree(x: number, y: number, i: number) {
      const cell =
        Math.floor(((x + 1) * cells) / 2) +
        cells * Math.floor(((y + 1) * cells) / 2);
      if (occupied.has(cell)) return;
      const meters = elevation(heights, x, y);
      if (meters < 1) return;
      occupied.add(cell);
      const z = (meters - center) * scale,
        size = treeScale * firTaper(meters) * (0.62 + random() * 0.55);
      plant(trunks, x, y, z, size);
      const pixel = i * 4;
      tint.setRGB(
        data[pixel] / 255,
        data[pixel + 1] / 255,
        data[pixel + 2] / 255,
        T.SRGBColorSpace,
      );
      tint.lerp(pineGreen, 0.65).multiplyScalar(0.75 + random() * 0.7);
      plant(firs, x, y, z, size, tint);
    }
    // Give mapped parks first pick of the budget. Keep meadow interiors open,
    // placing extra trees on grassy edges only beside existing canopy.
    if (zones?.includes(PARK)) {
      const spacing = Math.max(1, Math.round((4.5 * n * scale) / 2));
      const sites: number[] = [];
      for (let row = 10; row < n - 10 - spacing; row += spacing) {
        for (let col = 10; col < n - 10 - spacing; col += spacing) {
          const u = col + Math.floor(random() * spacing),
            v = row + Math.floor(random() * spacing);
          const i = v * n + u;
          if (
            zones[i] !== PARK ||
            clear[i * 4 + 3] ||
            !parkTreeSite(cover, i, n)
          )
            continue;
          sites.push(i);
        }
      }
      // Sample without replacement so the budget covers the whole map.
      while (sites.length && trunks.count < treeCapacity * 0.65) {
        const j = Math.floor(random() * sites.length);
        const i = sites[j];
        sites[j] = sites[sites.length - 1];
        sites.pop();
        const x = (2 * ((i % n) + 0.5)) / n - 1,
          y = 1 - (2 * (Math.floor(i / n) + 0.5)) / n;
        placeTree(x, y, i);
      }
    }
    // Each cluster represents a forest patch at the scale of the model.
    for (let j = 0; j < 1360 * density && trunks.count < treeCapacity; j++) {
      const cx = random() * 2 - 1,
        cy = random() * 2 - 1;
      for (let k = 0; k < 7 && trunks.count < treeCapacity; k++) {
        const x = cx + (random() - 0.5) * 0.13,
          y = cy + (random() - 0.5) * 0.13;
        // Stop at a crown radius so the outer forest meets the inner one.
        if (
          Math.max(Math.abs(x), Math.abs(y)) >
          1 - (treeScale * crownWidth) / 2
        )
          continue;
        const i =
          Math.floor(((1 - y) * n) / 2) * n + Math.floor(((1 + x) * n) / 2);
        if (zones?.[i] === BLOCKED || !wooded(i) || clear[i * 4 + 3]) continue;
        placeTree(x, y, i);
      }
    }

    seed = 7469; // Keep ground cover independent of the tree sampling budget.
    const rocks = instances(new T.DodecahedronGeometry(1).scale(1, 0.72, 0.66));
    const shrubs = instances(
      new T.IcosahedronGeometry(1, 1).scale(1, 0.86, 0.8),
    );
    const blades = instances(
      new T.ConeGeometry(0.32, 1, 4).rotateX(Math.PI / 2).translate(0, 0, 0.45),
    );
    // Sample clusters on bare, steep rock or grassy patches. Sizes are in
    // metres, so a roadside boulder cannot become a mountain at wider scales.
    if (2 / scale < 4000)
      for (let j = 0; j < 2100; j++) {
        const cx = random() * 1.96 - 0.98,
          cy = random() * 1.96 - 0.98;
        const dx = heightAt(cx + 0.005, cy) - heightAt(cx - 0.005, cy);
        const dy = heightAt(cx, cy + 0.005) - heightAt(cx, cy - 0.005);
        const slope = Math.hypot(dx, dy) / 0.01;
        for (let k = 0; k < 6; k++) {
          const x = cx + (random() - 0.5) * 0.026,
            y = cy + (random() - 0.5) * 0.026;
          const i =
            Math.floor(((1 - y) * n) / 2) * n + Math.floor(((1 + x) * n) / 2);
          if (
            clear[i * 4 + 3] ||
            cover[i] === 2 ||
            pixels[i * 4 + 2] ||
            elevation(heights, x, y) < 2
          )
            continue;
          const r = data[4 * i],
            g = data[4 * i + 1],
            b = data[4 * i + 2];
          const z = heightAt(x, y);
          const rock =
            cover[i] === 0 &&
            slope > 0.48 &&
            g > 75 &&
            Math.abs(r - g) < 28 &&
            Math.abs(g - b) < 42;
          const grass = cover[i] === 3 && slope < 0.6;
          if (!rock && !grass) continue;
          const mesh = rock ? rocks : random() < 0.4 ? shrubs : blades;
          if (mesh.count >= capacity) continue;
          const radius = rock ? 1.1 + random() * 3.8 : 0.55 + random() * 1.45;
          tint
            .setRGB(r / 255, g / 255, b / 255, T.SRGBColorSpace)
            .multiplyScalar(0.58 + random() * 0.65);
          plant(mesh, x, y, z, radius * scale, tint);
        }
      }

    let lastHeight = 0;
    function update(height: number, options: Layers) {
      firs.visible = trunks.visible = options.canopy;
      rocks.visible = options.rocks;
      blades.visible = shrubs.visible = options.meadow;
      if (height === lastHeight) return;
      lastHeight = height;
      for (const { mesh, index, z } of anchors) {
        mesh.getMatrixAt(index, matrix);
        matrix.elements[14] = z * height;
        mesh.setMatrixAt(index, matrix);
      }
      for (const mesh of [trunks, firs, rocks, shrubs, blades]) {
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
      }
    }
    return { update, rocks: rocks.count, meadow: blades.count + shrubs.count };
  }

  // A slim wooden plinth frames the terrain.
  function part(geo: T.BufferGeometry, color: number) {
    const mesh = new T.Mesh(
      geo,
      new T.MeshStandardMaterial({ color, side: T.DoubleSide }),
    );
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  }
  const base = part(
    new RoundedBoxGeometry(2.052, 2.052, 0.055, 3, 0.015),
    0x714634,
  );
  const trim = part(
    new RoundedBoxGeometry(2.026, 2.026, 0.026, 3, 0.008),
    0xc69b71,
  );
  // Move the roots with the terrain without stretching the canopy.
  function update(height: number, options: Layers) {
    landscape.setLayers(options);
    local?.update(height, options);
    structures?.update(height, options);
    base.position.z = floor * height - 0.038;
    trim.position.z = floor * height - 0.009;
  }
  return {
    group,
    base,
    trim,
    surface: landscape.material,
    range: landscape.range,
    available: {
      buildings: !!structures?.buildings,
      bridges: !!structures?.bridges,
      rocks: !!local?.rocks,
      meadow: !!local?.meadow,
      ...available,
    },
    wood,
    update,
    dispose() {
      landscape.dispose();
      wood.dispose();
      texture.dispose();
      group.children.forEach((child) => {
        if (child instanceof T.Mesh) {
          child.geometry.dispose();
          child.material.dispose();
        }
        if (child instanceof T.InstancedMesh) child.dispose();
      });
    },
  };
}

// Visible in the landscape, excluded from GPS depth tests.
export const treeLayer = 1;
