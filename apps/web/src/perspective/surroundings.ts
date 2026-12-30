import { outerForest } from "./forest";
import { waterMask } from "./parks";
import * as T from "three";
import {
  divisions,
  imageSize,
  heightBeyond,
  type HeightLevel,
  raster,
  type Frame,
} from "./terrain";
import { paint } from "./diorama";
import { landscapeMaterial, type Layers } from "./nature";

const extents = [3, 12] as const;
export type Region = {
  extent: number;
  heights: Float32Array;
  image: HTMLCanvasElement;
  water?: Uint8Array;
};

// A shared set of concentric levels lets all six cameras and live rotation
// reuse the same imagery. Never request the central high-resolution zoom here.
export async function loadRegions(
  frame: Frame,
  signal: AbortSignal,
  tiles?: Promise<string>,
) {
  return Promise.all(
    extents.map(async (requested) => {
      // Keep the outer ring inside the north and south limits of Web Mercator.
      const limit = (2 * Math.min(frame.cy, 1 - frame.cy)) / frame.width;
      const extent = Math.min(requested, limit);
      const width = frame.width * extent;
      const region = { ...frame, width, meters: frame.meters * extent };
      const zoom = (count: number) =>
        Math.max(0, Math.ceil(Math.log2(count / width)));
      const [heights, image, water] = await Promise.all([
        raster(region, false, signal, Math.min(14, zoom(1.5))),
        raster(region, true, signal, Math.min(17, zoom(extent === 3 ? 3 : 2))),
        tiles
          ? waterMask(region, imageSize, signal, tiles).catch(() => undefined)
          : undefined,
      ]);
      return { extent, heights, image, water };
    }),
  );
}

const rows = 80;
// Four trapezoids share the central plane's edge divisions. Rows get
// progressively farther apart with distance from the route.
export function sector(
  inner: HeightLevel,
  outer: HeightLevel,
  side: number,
  center: number,
  scale: number,
) {
  const geo = new T.PlaneGeometry(2, 2, divisions, rows);
  const p = geo.getAttribute("position"),
    uv = geo.getAttribute("uv");
  for (let row = 0; row <= rows; row++) {
    const radius =
      row === rows
        ? outer.extent
        : inner.extent * (outer.extent / inner.extent) ** (row / rows);
    for (let col = 0; col <= divisions; col++) {
      const t = radius * ((2 * col) / divisions - 1);
      // First side extends south, preserving PlaneGeometry winding.
      const x = [t, radius, -t, -radius][side],
        y = [-radius, t, radius, -t][side];
      const i = row * (divisions + 1) + col;
      p.setXYZ(i, x, y, (heightBeyond(x, y, inner, outer) - center) * scale);
      uv.setXY(
        i,
        0.5 + (0.5 * x) / outer.extent,
        0.5 + (0.5 * y) / outer.extent,
      );
    }
  }
  geo.computeVertexNormals();
  return geo;
}

// Feather imagery across levels in the same Mercator coordinates. Keep
// the central texture untouched when the studio base is visible.
export function feather(
  material: T.MeshStandardMaterial,
  coarse: T.Texture,
  ratio: number,
  enabled: { value: number },
) {
  const previous = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + "-feather";
  material.onBeforeCompile = function (shader, renderer) {
    previous.call(this, shader, renderer);
    shader.uniforms.outerMap = { value: coarse };
    shader.uniforms.extentRatio = { value: ratio };
    shader.uniforms.extendMap = enabled;
    shader.fragmentShader =
      "uniform sampler2D outerMap; uniform float extentRatio; uniform float extendMap;\n" +
      shader.fragmentShader.replace(
        "#include <map_fragment>",
        `
      #include <map_fragment>
      vec2 fromCenter = vMapUv - .5;
      float blend = smoothstep(.36,.50,length(fromCenter))*extendMap;
      diffuseColor.rgb=mix(diffuseColor.rgb,texture2D(outerMap,.5+fromCenter*extentRatio).rgb,blend);`,
      );
  };
  material.needsUpdate = true;
}

// A steep camera usually sees just the inner rows. Test blocks in model
// space so previews and exports with different lenses cull independently.
function bands(geo: T.PlaneGeometry) {
  const p = geo.getAttribute("position");
  const boxes: T.Box3[] = [];
  const point = new T.Vector3();
  for (let row = 0; row < rows; row += 8) {
    const box = new T.Box3();
    for (let i = row * (divisions + 1); i < (row + 9) * (divisions + 1); i++)
      box.expandByPoint(point.fromBufferAttribute(p, i));
    boxes.push(box);
  }
  return (frustum: T.Frustum) => {
    let end = boxes.length;
    while (end && !frustum.intersectsBox(boxes[end - 1])) end--;
    geo.setDrawRange(0, end * 8 * divisions * 6);
  };
}

export function surroundings(
  regions: Region[],
  central: Float32Array,
  center: number,
  scale: number,
  alpineOnly = false,
) {
  const group = new T.Group();
  const active = { value: 0 };
  const cull: ReturnType<typeof bands>[] = [];
  const levels = regions.map((region, i) => {
    const inner = regions[i - 1] ?? { extent: 1, heights: central };
    const painted = alpineOnly
      ? undefined
      : paint(region.image, region.heights, region.water);
    const surface =
      painted &&
      landscapeMaterial(
        painted.texture,
        painted.pixels,
        painted.n,
        (2 * region.extent) / scale,
      );
    const raw = new T.CanvasTexture(region.image);
    raw.colorSpace = T.SRGBColorSpace;
    const alpine = new T.MeshStandardMaterial({ map: raw, roughness: 1 });
    if (i === regions.length - 1) {
      for (const material of surface ? [surface.material, alpine] : [alpine]) {
        const previous = material.onBeforeCompile;
        const key = material.customProgramCacheKey();
        material.customProgramCacheKey = () => key + "-horizon";
        material.onBeforeCompile = function (shader, renderer) {
          previous.call(this, shader, renderer);
          shader.fragmentShader = shader.fragmentShader.replace(
            "#include <fog_fragment>",
            `
            #include <fog_fragment>
            #ifdef USE_FOG
              float horizon=smoothstep(.28,.485,length(vMapUv-.5));
              gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,horizon);
            #endif`,
          );
        };
      }
    }
    const meshes = Array.from({ length: 4 }, (_, side) => {
      const mesh = new T.Mesh(
        sector(inner, region, side, center, scale),
        surface?.material ?? alpine,
      );
      cull.push(bands(mesh.geometry));
      mesh.receiveShadow = true;
      group.add(mesh);
      return mesh;
    });
    const forest =
      i === 0 && painted
        ? outerForest(
            meshes.map((m) => m.geometry),
            painted.cover,
            painted.data,
            region.extent,
            center,
            scale,
          )
        : undefined;
    if (forest) group.add(forest.mesh);
    return {
      raw,
      texture: painted?.texture ?? raw,
      alpine,
      surface,
      meshes,
      forest,
    };
  });
  for (let i = 1; i < levels.length; i++) {
    const ratio = regions[i - 1].extent / regions[i].extent;
    feather(levels[i - 1].alpine, levels[i].raw, ratio, active);
    const surface = levels[i - 1].surface;
    if (surface) feather(surface.material, levels[i].texture, ratio, active);
  }
  const frustum = new T.Frustum();
  const clip = new T.Matrix4();
  return {
    group,
    active,
    first: levels[0],
    ratio: 1 / regions[0].extent,
    update(isAlpine: boolean, layers: Layers, height: number) {
      for (const level of levels) {
        level.surface?.setLayers(layers);
        level.forest?.update(height, !isAlpine && layers.canopy);
        for (const mesh of level.meshes)
          mesh.material =
            isAlpine || !level.surface ? level.alpine : level.surface.material;
      }
    },
    focus(d: number, camera: T.PerspectiveCamera, height: number) {
      camera.updateMatrixWorld();
      clip
        .multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
        .scale(new T.Vector3(1, 1, height));
      frustum.setFromProjectionMatrix(clip);
      for (const update of cull) update(frustum);
      for (const level of levels)
        if (level.surface) level.surface.range.value = d;
    },
    dispose() {
      for (const l of levels) {
        l.meshes.forEach((m) => m.geometry.dispose());
        l.forest?.dispose();
        l.raw.dispose();
        if (l.surface) l.texture.dispose();
        l.alpine.dispose();
        l.surface?.dispose();
      }
    },
  };
}
