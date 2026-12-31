import type { Endpoints } from "./artwork";
import { alpineLine, alpineRim, artworkSize, strokeWidth } from "./routeInk";
import { surroundings, feather, type Region } from "./surroundings";
import { clearSight, scout, fieldOfView, type Shot } from "./scout";
import type { ParkMap } from "./parks";
import type { Layers } from "./nature";
import { makeDiorama, treeLayer } from "./diorama";
import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import {
  divisions,
  drape,
  elevation,
  smoothRegionalTrack,
  type Frame,
} from "./terrain";

export const styles = ["Diorama", "Alpine"] as const;
export const visibility = ["Natural", "Ghosted", "Always visible"] as const;
export type Settings = {
  layers: Layers;
  osm: boolean;
  opacity: number;
  style: (typeof styles)[number];
  height: number;
  mode: (typeof visibility)[number];
};
export type View = { angle: number; bearing: number; zoom: number };

function skirt(surface: T.PlaneGeometry, floor: number) {
  const p = surface.getAttribute("position"),
    rows = divisions + 1;
  const edge: number[] = [];
  for (let i = 0; i < divisions; i++) edge.push(i);
  for (let i = 0; i < divisions; i++) edge.push(i * rows + divisions);
  for (let i = 0; i < divisions; i++) edge.push(rows * rows - 1 - i);
  for (let i = 0; i < divisions; i++) edge.push((divisions - i) * rows);
  const vertices: number[] = [];
  edge.forEach((a, i) => {
    const b = edge[(i + 1) % edge.length];
    const add = (i: number, z: number) =>
      vertices.push(p.getX(i), p.getY(i), z);
    add(a, p.getZ(a));
    add(b, p.getZ(b));
    add(a, floor);
    add(b, p.getZ(b));
    add(b, floor);
    add(a, floor);
  });
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  const uv = [];
  for (let i = 0; i < vertices.length; i += 3) {
    const x = vertices[i],
      y = vertices[i + 1],
      z = vertices[i + 2];
    uv.push((x + y) / 2, z - floor);
  }
  geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  return geo;
}

export function createScene(
  host: HTMLDivElement,
  frame: Frame,
  h: Float32Array,
  image: HTMLCanvasElement,
  onView: (view: View) => void,
  parkMap?: ParkMap,
  regions?: Region[],
  sharedRenderer?: T.WebGLRenderer,
  alpineOnly = false,
) {
  const renderer =
    sharedRenderer ?? new T.WebGLRenderer({ alpha: true, antialias: true });
  const canvas = renderer.domElement;
  host.append(canvas);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(fieldOfView, 1, 0.008, 60);
  const routeLayerId = 2;
  camera.layers.enable(treeLayer);
  camera.layers.enable(routeLayerId);
  camera.up.set(0, 0, 1);
  const controls = new OrbitControls(camera, canvas);
  controls.maxPolarAngle = (78 * Math.PI) / 180;
  controls.minPolarAngle = 0.02;
  controls.screenSpacePanning = false;
  controls.minDistance = 0.18;
  controls.maxDistance = 18;

  const sun = new T.DirectionalLight(0xfff2de, 2.1);
  sun.position.set(-2, -1, 1.6);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, {
    left: -1.6,
    right: 1.6,
    top: 1.6,
    bottom: -1.6,
    near: 0.1,
    far: 7,
  });
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.003;
  const sky = new T.HemisphereLight(0xf4f8ff, 0xc2b5a0, 1.65);
  sky.position.set(0, 0, 1);
  scene.add(sky, sun);

  let lo = Infinity;
  for (const v of h) lo = Math.min(lo, v);
  const scale = 2 / frame.meters;
  const route: number[] = [];
  const breaks = new Set<number>();
  let start = 0;
  for (const end of [...frame.breaks, frame.points.length]) {
    if (start) breaks.add(route.length);
    const segment = smoothRegionalTrack(
      frame.points.slice(start, end),
      frame.meters,
    );
    const path = drape(segment, h);
    for (const coordinate of path) route.push(coordinate);
    start = end;
  }
  const center =
    (route.reduce((sum, v, i) => (i % 3 === 2 ? sum + v : sum), 0) * 3) /
    route.length;
  const geometry = new T.PlaneGeometry(2, 2, divisions, divisions);
  const p = geometry.getAttribute("position");
  for (let i = 0; i < p.count; i++) p.setZ(i, (h[i] - center) * scale);
  const floor = (lo - center) * scale - 0.065;
  let miniature: ReturnType<typeof makeDiorama> | undefined;
  geometry.computeVertexNormals();
  const texture = new T.CanvasTexture(image);
  texture.colorSpace = T.SRGBColorSpace;
  const photo = new T.MeshStandardMaterial({ map: texture, roughness: 1 });
  const land = new T.Mesh(geometry, photo);
  land.receiveShadow = land.castShadow = true;
  const wall = new T.Mesh(
    skirt(geometry, floor),
    new T.MeshStandardMaterial({ side: T.DoubleSide }),
  );
  const model = new T.Group();
  model.add(land, wall);
  scene.add(model);
  const world = regions?.length
    ? surroundings(regions, h, center, scale, alpineOnly)
    : undefined;
  let extended = !!world;
  const haze = new T.Fog(0xe2e8e6, 1, 8);
  if (world) {
    model.add(world.group);
    feather(photo, world.first.raw, world.ratio, world.active);
  }
  function present(landscape: boolean, d: number, view = camera) {
    const expand = landscape && !!world;
    if (world) {
      world.group.visible = expand;
      world.active.value = Number(expand);
      if (expand) world.focus(d, view, model.scale.z);
    }
    if (wall.visible === expand) renderer.shadowMap.needsUpdate = true;
    wall.visible = !expand;
    if (miniature) {
      miniature.base.visible = miniature.trim.visible = !expand;
      miniature.range.value = d;
    }
    haze.near = Math.max(0.05, d - 0.55);
    haze.far = d + 5.6;
    scene.fog = expand ? haze : null;
    scene.background = expand ? haze.color : null;
  }
  for (let i = 2; i < route.length; i += 3)
    route[i] = (route[i] - center) * scale;
  const segments: number[] = [];
  for (let i = 3; i < route.length; i += 3) {
    if (breaks.has(i)) continue;
    for (let j = i - 3; j < i + 3; j++) segments.push(route[j]);
  }
  function projectEndpoints(view: T.PerspectiveCamera): Endpoints {
    const project = (i: number): Endpoints[0] => {
      const p = new T.Vector3(
        segments[i],
        segments[i + 1],
        segments[i + 2] * model.scale.z,
      ).project(view);
      return Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1 && Math.abs(p.z) <= 1
        ? [(p.x + 1) / 2, (1 - p.y) / 2]
        : null;
    };
    return segments.length
      ? [project(0), project(segments.length - 3)]
      : [null, null];
  }
  const lineGeo = new LineSegmentsGeometry().setPositions(segments);
  function stroke(width: number, hex: number) {
    const material = new LineMaterial({
      color: hex,
      linewidth: width,
      transparent: true,
      depthWrite: false,
    });
    const line = new LineSegments2(lineGeo, material);
    line.layers.set(routeLayerId);
    line.renderOrder = model.children.length;
    model.add(line);
    return line;
  }
  const ghost = stroke(2, 0xff673e),
    rim = stroke(6, 0xffffff),
    line = stroke(strokeWidth, 0xfb441d);
  rim.material.opacity = 0.84;
  line.computeLineDistances();
  ghost.material.dashed = true;
  ghost.material.dashSize = 0.016;
  ghost.material.gapSize = 0.012;
  ghost.material.depthFunc = T.GreaterDepth;
  ghost.material.opacity = 0.64;
  // Give the line a small depth bias to avoid stitching into the mesh.
  for (const edge of [line, rim, ghost]) {
    edge.material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace(
        "gl_Position = clip;",
        "gl_Position = clip; gl_Position.z -= .000012 * clip.w;",
      );
    };
  }
  let overlay: T.Mesh<T.PlaneGeometry, T.MeshBasicMaterial> | undefined;
  let current: Settings;
  let distance = 4;
  let pending = 0;
  // Trees still cast shadows and occlude one another. For the GPS pass,
  // rebuild only solid terrain and structure depth, leaving the colour intact.
  const depth = new T.MeshBasicMaterial({ colorWrite: false });
  // Apply the selected ink only to the live view. The exported GPS mask
  // always uses the fixed colours decoded by routeField.
  let previewInk: { color: string; edge: string } | null | undefined;
  function renderView(
    view: T.PerspectiveCamera,
    pass: "full" | "terrain" | "route" = "full",
  ) {
    const mask = view.layers.mask;
    const background = scene.background;
    const autoClear = renderer.autoClear;
    const preview = pass === "full" && previewInk !== undefined;
    try {
      if (preview && previewInk) {
        line.material.color.set(previewInk.color);
        ghost.material.color.copy(line.material.color);
        rim.material.color.set(previewInk.edge);
      } else if (preview) view.layers.disable(routeLayerId);
      if (pass !== "route") {
        if (
          pass === "full" &&
          (!miniature?.group.visible ||
            !current.layers.canopy ||
            !line.material.depthTest)
        ) {
          renderer.render(scene, view);
          return;
        }
        view.layers.disable(routeLayerId);
        renderer.render(scene, view);
        if (pass === "terrain") return;
      }

      scene.background = null;
      // Let Three clear to transparent after switching off the sky colour.
      renderer.autoClear = pass === "route";
      if (!renderer.autoClear) renderer.clearDepth();
      if (line.material.depthTest) {
        view.layers.set(0);
        scene.overrideMaterial = depth;
        renderer.render(scene, view);
        scene.overrideMaterial = null;
        renderer.autoClear = false;
      }
      view.layers.set(routeLayerId);
      renderer.render(scene, view);
    } finally {
      scene.overrideMaterial = null;
      renderer.autoClear = autoClear;
      scene.background = background;
      view.layers.mask = mask;
      if (preview && previewInk) {
        line.material.color.set(alpineLine);
        ghost.material.color.copy(line.material.color);
        rim.material.color.set(alpineRim);
      }
    }
  }
  function draw() {
    if (pending) return;
    pending = requestAnimationFrame(() => {
      pending = 0;
      const d = controls.getDistance();
      present(extended, d);
      renderView(camera);
      onView({
        angle: Math.round((controls.getPolarAngle() * 180) / Math.PI),
        bearing: Math.round(T.MathUtils.radToDeg(controls.getAzimuthalAngle())),
        zoom: distance / d,
      });
    });
  }
  controls.addEventListener("change", draw);
  let aspect = 0;
  function resize() {
    const w = host.clientWidth,
      h = host.clientHeight;
    if (!w || !h) return;
    camera.aspect = aspect || w / h;
    const width = Math.min(w, h * camera.aspect);
    renderer.setSize(width, width / camera.aspect);
    canvas.classList.toggle("pl-framed", !!aspect);
    camera.updateProjectionMatrix();
    const last = distance;
    // Leave space for the deep exposed edge of mountain scenes.
    distance = Math.max(
      4.15 + Math.max(0, -floor - 0.12) * 2.25,
      4.85 / camera.aspect,
    );
    camera.position
      .sub(controls.target)
      .multiplyScalar(distance / last)
      .add(controls.target);
    controls.update();
    draw();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  let animation = 0;
  let destination: Shot | undefined;
  function stop() {
    destination = undefined;
    cancelAnimationFrame(animation);
  }
  controls.addEventListener("start", stop);
  function fly(shot: Shot) {
    stop();
    destination = shot;
    const from = controls.target.clone();
    const offset = camera.position.clone().sub(from);
    const startAngle = Math.atan2(-offset.x, -offset.y);
    const delta =
      T.MathUtils.euclideanModulo(
        T.MathUtils.degToRad(shot.bearing) - startAngle + Math.PI,
        2 * Math.PI,
      ) - Math.PI;
    const startTilt = controls.getPolarAngle();
    const start = performance.now();
    const duration = matchMedia("(prefers-reduced-motion: reduce)").matches
      ? 0
      : 620;
    function step(now: number) {
      const t = duration ? T.MathUtils.smoothstep(now - start, 0, duration) : 1;
      const b = startAngle + delta * t;
      const a = T.MathUtils.lerp(startTilt, T.MathUtils.degToRad(shot.tilt), t);
      const d = T.MathUtils.lerp(
        offset.length(),
        shot.position.distanceTo(shot.target),
        t,
      );
      controls.target.lerpVectors(from, shot.target, t);
      camera.position
        .set(
          -Math.sin(b) * Math.sin(a),
          -Math.cos(b) * Math.sin(a),
          Math.cos(a),
        )
        .multiplyScalar(d)
        .add(controls.target);
      controls.update();
      if (t < 1) animation = requestAnimationFrame(step);
      else destination = undefined;
    }
    step(start);
  }
  function reset(detail = false) {
    stop();
    const [x, y] = frame.points[Math.floor(frame.points.length * 0.48)];
    const z = (elevation(h, x, y) - center) * scale;
    if (detail) controls.target.set(x, y, z * model.scale.z);
    else controls.target.set(0, 0, 0);
    camera.position
      .set(0.34, -0.686, 0.643)
      .normalize()
      .multiplyScalar(distance * (detail ? 0.33 : 1))
      .add(controls.target);
    controls.update();
    draw();
  }
  resize();
  reset();
  function apply(settings: Settings) {
    const { style, height, mode } = settings;
    const alpine = style === "Alpine";
    if (
      !current ||
      current.style !== style ||
      current.height !== height ||
      current.layers !== settings.layers
    ) {
      model.scale.z = height;
      if (!alpine && !miniature) {
        miniature = makeDiorama(
          image,
          frame.points,
          h,
          center,
          scale,
          floor,
          parkMap,
          frame.breaks,
        );
        if (world)
          feather(
            miniature.surface,
            world.first.texture,
            world.ratio,
            world.active,
          );
        scene.add(miniature.group);
      }
      if (miniature) miniature.group.visible = !alpine;
      const active = alpine ? undefined : miniature;
      active?.update(height, settings.layers);
      land.material = active?.surface ?? photo;
      world?.update(alpine, settings.layers, height);
      sun.color.set(alpine ? 0xfff2de : 0xffe6bf);
      sun.intensity = alpine ? 2.1 : 2.4;
      const grain = active?.wood ?? null;
      if (wall.material.map !== grain) {
        wall.material.map = grain;
        wall.material.needsUpdate = true;
      }
      wall.material.color.set(alpine ? 0x65736b : 0xffffff);
      sky.intensity = alpine ? 2.35 : 2.28;
      sun.position.z = alpine ? 1.12 : 1.82;
      renderer.shadowMap.needsUpdate = true;
      line.material.color.set(alpine ? alpineLine : 0xf5401c);
      rim.material.color.set(alpine ? alpineRim : 0xffefb1);
      ghost.material.color.copy(line.material.color);
    }
    if (settings.osm && parkMap && !overlay) {
      const map = new T.CanvasTexture(parkMap.overlay());
      map.colorSpace = T.SRGBColorSpace;
      overlay = new T.Mesh(
        geometry,
        new T.MeshBasicMaterial({
          map,
          transparent: true,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
          toneMapped: false,
        }),
      );
      overlay.renderOrder = 1;
      model.add(overlay);
    }
    if (overlay) {
      overlay.visible = settings.osm;
      overlay.material.opacity = settings.opacity;
    }
    current = settings;
    ghost.visible = mode === "Ghosted";
    line.material.depthTest = rim.material.depthTest =
      mode !== "Always visible";
    draw();
    return miniature?.available;
  }
  // Render directly into the drawing buffer, then restore the interactive
  // viewport before the browser paints. A separate camera leaves orbit state intact.
  function snapshot(
    longEdge: number,
    shot?: Shot,
    credits?: string,
    routeLayer?: HTMLCanvasElement,
  ) {
    if (!shot && destination) {
      camera.position.copy(destination.position);
      controls.target.copy(destination.target);
      stop();
      controls.update();
    }
    const view = camera.clone();
    if (shot) {
      view.position.copy(shot.position);
      view.lookAt(shot.target);
    }
    const width = Math.round(longEdge * Math.min(1, view.aspect));
    const height = Math.round(longEdge / Math.max(1, view.aspect));
    const size = renderer.getSize(new T.Vector2());
    const ratio = renderer.getPixelRatio();
    const strokes = [line, rim, ghost];
    const widths = strokes.map((s) => s.material.linewidth);
    const viewer = current;
    try {
      // AI artwork needs a matched aerial reference and GPS pass. Keep
      // the camera and terrain height, but exclude the debug map overlay.
      if (routeLayer && (viewer.style !== "Alpine" || viewer.osm)) {
        apply({ ...viewer, style: "Alpine", osm: false });
      }
      renderer.setDrawingBufferSize(width, height, 1);
      const gl = renderer.getContext();
      if (gl.drawingBufferWidth !== width || gl.drawingBufferHeight !== height)
        throw new Error("Unsupported render size");
      strokes.forEach(
        (s, i) =>
          (s.material.linewidth = widths[i] * Math.max(0.45, longEdge / 1000)),
      );
      present(
        shot ? shot.name !== "Miniature" : extended,
        view.position.distanceTo(shot?.target ?? controls.target),
        view,
      );
      renderView(view, routeLayer ? "terrain" : "full");
      const output = document.createElement("canvas");
      output.width = width;
      output.height = height;
      const ctx = output.getContext("2d")!;
      const alpine = current.style === "Alpine";
      const gradient = alpine
        ? ctx.createLinearGradient(0, 0, 0, height)
        : ctx.createRadialGradient(
            width * 0.45,
            height * 0.32,
            0,
            width * 0.45,
            height * 0.32,
            longEdge * 0.9,
          );
      gradient.addColorStop(0, alpine ? "#cbdbe1" : "#faf7ee");
      gradient.addColorStop(1, alpine ? "#eeeadb" : "#dbd1bf");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, width, height);
      ctx.shadowColor = "#16262036";
      ctx.shadowBlur = longEdge * 0.023;
      ctx.shadowOffsetY = longEdge * 0.024;
      ctx.drawImage(canvas, 0, 0);
      if (credits) {
        ctx.shadowColor = "transparent";
        const font = width / 132;
        ctx.font = font + "px sans-serif";
        ctx.fillStyle = "#fffefaeb";
        ctx.fillRect(0, height - font * 2, width, font * 2);
        ctx.textAlign = "center";
        ctx.fillStyle = "#383d38";
        ctx.fillText(credits, width / 2, height - font * 0.65, width * 0.97);
      }
      if (routeLayer) {
        renderView(view, "route");
        routeLayer.width = width;
        routeLayer.height = height;
        routeLayer.getContext("2d")!.drawImage(canvas, 0, 0);
      }
      return output;
    } finally {
      if (current !== viewer) apply(viewer);
      renderer.setDrawingBufferSize(size.x, size.y, ratio);
      strokes.forEach((s, i) => (s.material.linewidth = widths[i]));
      // Gallery scenes are disposed immediately after their single snapshot.
      if (!sharedRenderer) {
        present(extended, controls.getDistance());
        renderView(camera);
      }
    }
  }
  return {
    fly,
    hasLandscape: !!world,
    setLandscape(value: boolean) {
      extended = !!world && value;
      draw();
    },
    get aspect() {
      return camera.aspect;
    },
    get frameAspect() {
      return aspect;
    },
    snapshot,
    restore(pose: { position: number[]; target: number[] }) {
      stop();
      camera.position.fromArray(pose.position);
      controls.target.fromArray(pose.target);
      controls.update();
      draw();
    },
    endpoints: () => projectEndpoints(camera),
    previewRoute(ink: typeof previewInk) {
      previewInk = ink;
      draw();
    },
    cameraState(freeze = false) {
      if (freeze) stop();
      const eye = camera.position;
      const target = controls.target;
      const view = camera.clone();
      view.position.copy(eye);
      view.lookAt(target);
      view.updateMatrixWorld();
      const terrain = h.map((v) => (v - center) * scale * model.scale.z);
      const levels = regions?.map((r) => ({
        extent: r.extent,
        heights: r.heights.map((v) => (v - center) * scale * model.scale.z),
      }));
      let top = 0,
        bottom = 0;
      let clipped = false,
        hidden = 0,
        samples = 0;
      const step = Math.max(1, Math.floor(route.length / 900)) * 3;
      const point = new T.Vector3();
      for (let i = 0; i < route.length; i += 3) {
        point.set(route[i], route[i + 1], route[i + 2] * model.scale.z);
        if (i % step === 0) {
          samples++;
          if (!clearSight(point, eye, terrain, levels)) hidden++;
        }
        point.project(view);
        if (Math.abs(point.x) <= 1 && Math.abs(point.y) <= 1) {
          if (point.y > 0.56) top++;
          if (point.y < -0.56) bottom++;
        }
        if (
          Math.abs(point.x) > 0.99 ||
          Math.abs(point.y) > 0.99 ||
          Math.abs(point.z) > 1
        )
          clipped = true;
      }
      return {
        position: eye.toArray(),
        target: target.toArray(),
        endpoints: projectEndpoints(view),
        clipped,
        titleAtTop: top <= bottom,
        occlusion: hidden / Math.max(1, samples),
      };
    },
    captureArtwork() {
      const route = document.createElement("canvas");
      const terrain = snapshot(artworkSize, undefined, undefined, route);
      return { terrain, route, meters: frame.meters };
    },
    setAspect(value: number) {
      stop();
      aspect = value;
      resize();
    },
    scout() {
      stop();
      const terrain = h.map((v) => (v - center) * scale);
      const levels = regions?.map((r) => ({
        extent: r.extent,
        heights: r.heights.map((z) => (z - center) * scale * model.scale.z),
      }));
      return scout(
        route,
        terrain,
        floor,
        model.scale.z,
        camera.aspect,
        levels,
        breaks,
      );
    },
    apply,
    reset,
    zoom: (factor: number) => {
      stop();
      camera.position
        .sub(controls.target)
        .multiplyScalar(factor)
        .add(controls.target);
      controls.update();
    },
    dispose() {
      stop();
      observer.disconnect();
      cancelAnimationFrame(pending);
      controls.dispose();
      for (const geo of [wall.geometry, geometry, lineGeo]) geo.dispose();
      for (const material of [
        depth,
        wall.material,
        line.material,
        ghost.material,
        rim.material,
        photo,
      ])
        material.dispose();
      overlay?.material.map?.dispose();
      overlay?.material.dispose();
      texture.dispose();
      world?.dispose();
      miniature?.dispose();
      sun.shadow.dispose();
      if (!sharedRenderer) renderer.dispose();
      canvas.remove();
    },
  };
}
