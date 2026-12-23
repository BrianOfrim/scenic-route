import type { ParkMap } from "./parks";
import type { Layers } from "./nature";
import { makeDiorama } from "./diorama";
import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { Line2 } from "three/examples/jsm/lines/Line2.js";
import { LineGeometry } from "three/examples/jsm/lines/LineGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { divisions, drape, elevation, type Frame } from "./terrain";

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
) {
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
  const canvas = renderer.domElement;
  host.append(canvas);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(35, 1, 0.008, 30);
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
  const route = drape(frame.points, h);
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
  for (let i = 2; i < route.length; i += 3)
    route[i] = (route[i] - center) * scale;
  const lineGeo = new LineGeometry().setPositions(route);
  function stroke(width: number, hex: number) {
    const material = new LineMaterial({
      color: hex,
      linewidth: width,
      transparent: true,
      depthWrite: false,
    });
    const line = new Line2(lineGeo, material);
    line.renderOrder = model.children.length;
    model.add(line);
    return line;
  }
  const ghost = stroke(2, 0xff673e),
    rim = stroke(6, 0xffffff),
    line = stroke(3.4, 0xfb441d);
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
  function draw() {
    if (pending) return;
    pending = requestAnimationFrame(() => {
      pending = 0;
      const d = controls.getDistance();
      if (miniature) miniature.range.value = d;
      renderer.render(scene, camera);
      onView({
        angle: Math.round((controls.getPolarAngle() * 180) / Math.PI),
        bearing: Math.round(T.MathUtils.radToDeg(controls.getAzimuthalAngle())),
        zoom: distance / d,
      });
    });
  }
  controls.addEventListener("change", draw);
  function resize() {
    const w = host.clientWidth,
      h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    camera.aspect = w / h;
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
  function reset(detail = false) {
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
          parkMap?.zones,
        );
        scene.add(miniature.group);
      }
      if (miniature) miniature.group.visible = !alpine;
      const active = alpine ? undefined : miniature;
      active?.update(height, settings.layers);
      land.material = active?.surface ?? photo;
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
      line.material.color.set(alpine ? 0xffec36 : 0xf5401c);
      rim.material.color.set(alpine ? 0x291600 : 0xffefb1);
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
  return {
    apply,
    reset,
    zoom: (factor: number) => {
      camera.position
        .sub(controls.target)
        .multiplyScalar(factor)
        .add(controls.target);
      controls.update();
    },
    dispose() {
      observer.disconnect();
      cancelAnimationFrame(pending);
      controls.dispose();
      for (const geo of [wall.geometry, geometry, lineGeo]) geo.dispose();
      for (const material of [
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
      miniature?.dispose();
      sun.shadow.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}
