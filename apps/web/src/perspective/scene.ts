import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { Line2 } from "three/examples/jsm/lines/Line2.js";
import { LineGeometry } from "three/examples/jsm/lines/LineGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { divisions, drape, elevation, type Frame } from "./terrain";

export const styles = [
  "Sculpted",
  "Alpine",
  "Topographic",
  "Diorama",
  "Cinematic",
] as const;
export const visibility = ["Natural", "Ghosted", "Always visible"] as const;
export type Settings = {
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
  geo.computeVertexNormals();
  return geo;
}

function reliefMaterial(
  heights: Float32Array,
  geometry: T.PlaneGeometry,
  interval: number,
) {
  geometry.setAttribute("altitude", new T.BufferAttribute(heights, 1));
  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
  });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      "attribute float altitude; varying float meters;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n meters=altitude;",
      );
    shader.fragmentShader =
      "varying float meters;\n" +
      shader.fragmentShader.replace(
        "#include <color_fragment>",
        `#include <color_fragment>
      float level = meters / ${interval.toFixed(1)};
      float spacing = max(fwidth(level), 0.0001);
      float width = abs(fract(level + 0.5) - 0.5) / spacing;
      float ink = (1.0 - smoothstep(0.15, 1.05, width)) * (1.0 - smoothstep(0.24,0.65,spacing));
      if(meters>0.1) diffuseColor.rgb *= 1.0 - ink * 0.48;`,
      );
  };
  return material;
}

export function createScene(
  host: HTMLDivElement,
  frame: Frame,
  h: Float32Array,
  onView: (view: View) => void,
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

  const sun = new T.DirectionalLight(0xfff2dc, 2.1);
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

  let lo = Infinity,
    hi = -Infinity;
  for (const v of h) {
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  const scale = 2 / frame.meters;
  const route = drape(frame.points, h);
  const center =
    (route.reduce((sum, v, i) => (i % 3 === 2 ? sum + v : sum), 0) * 3) /
    route.length;
  const geometry = new T.PlaneGeometry(2, 2, divisions, divisions);
  const p = geometry.getAttribute("position");
  const colors = new T.BufferAttribute(new Float32Array(p.count * 3), 3);
  const trees = new T.InstancedMesh(
    new T.ConeGeometry(0.004, 0.019, 6).rotateX(Math.PI / 2),
    new T.MeshStandardMaterial({ color: 0x285246 }),
    3600,
  );
  const matrix = new T.Matrix4();
  let count = 0;
  const low = new T.Color(0x3b826c),
    high = new T.Color(0xffe1af),
    snow = new T.Color(0xfff7e8);
  const color = new T.Color();
  for (let i = 0; i < p.count; i++) {
    const z = (h[i] - center) * scale;
    p.setZ(i, z);
    const t = (h[i] - lo) / Math.max(1, hi - lo);
    color
      .copy(low)
      .lerp(high, Math.min(1, t * 1.5))
      .lerp(snow, Math.max(0, t * 3 - 2));
    if (h[i] <= 0) color.set(0x68afbb);
    colors.setXYZ(i, color.r, color.g, color.b);
    const seed = Math.sin(i * 13.431) * 3117.532;
    if (
      t > 0.06 &&
      t < 0.58 &&
      h[i] > 1 &&
      seed - Math.floor(seed) < 0.022 &&
      count < trees.instanceMatrix.count
    ) {
      matrix
        .makeScale(1, 1, 0.6 + t)
        .setPosition(p.getX(i), p.getY(i), z + 0.007);
      trees.setMatrixAt(count++, matrix);
    }
  }
  trees.count = count;
  trees.castShadow = true;
  geometry.setAttribute("color", colors);
  geometry.computeVertexNormals();
  const clay = new T.MeshStandardMaterial({ color: 0xf2efea, roughness: 1 });
  const topo = reliefMaterial(
    h,
    geometry,
    hi - lo > 1200 ? 100 : hi - lo > 250 ? 25 : 5,
  );
  const forest = new T.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
  });
  const photo = new T.MeshStandardMaterial({ roughness: 1 });
  const night = new T.MeshStandardMaterial({ color: 0x507c8b, roughness: 1 });
  const land = new T.Mesh(geometry, clay);
  land.receiveShadow = land.castShadow = true;
  const wall = new T.Mesh(
    skirt(geometry, (lo - center) * scale - 0.065),
    new T.MeshStandardMaterial({ side: T.DoubleSide }),
  );
  const model = new T.Group();
  model.add(land, wall, trees);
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
      fog: false,
    });
    const line = new Line2(lineGeo, material);
    line.renderOrder = model.children.length;
    model.add(line);
    return line;
  }
  const ghost = stroke(2, 0xff673e),
    rim = stroke(6, 0xffffff),
    line = stroke(3.4, 0xfb441d);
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
  let current: Settings;
  let distance = 4;
  let pending = 0;
  function draw() {
    if (pending) return;
    pending = requestAnimationFrame(() => {
      pending = 0;
      const d = controls.getDistance();
      if (scene.fog instanceof T.Fog) {
        scene.fog.near = d - 0.95;
        scene.fog.far = d + 1.75;
      }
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
    distance = Math.max(4.15, 4.85 / camera.aspect);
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
    const dark = style === "Cinematic",
      mini = style === "Diorama";
    if (!current || current.style !== style || current.height !== height) {
      model.scale.z = height;
      land.material = {
        Sculpted: clay,
        Topographic: topo,
        Diorama: forest,
        Cinematic: night,
        Alpine: photo,
      }[style];
      trees.visible = mini;
      wall.material.color.set(
        dark
          ? 0x17323d
          : mini
            ? 0x996343
            : style === "Sculpted"
              ? 0xeee6d8
              : 0x65736b,
      );
      sky.intensity = dark ? 0.85 : style === "Alpine" ? 2.35 : 1.48;
      sun.position.z = dark ? 0.65 : style === "Alpine" ? 1.12 : 1.32;
      sun.color.set(dark ? 0xffbe83 : 0xfff2de);
      scene.fog = dark ? new T.Fog(0x739299, 2, 5) : null;
      renderer.shadowMap.needsUpdate = true;
      line.material.color.set(
        dark ? 0xffed8a : style === "Alpine" ? 0xffec36 : 0xf5401c,
      );
      rim.material.color.set(
        dark ? 0xff8e2e : style === "Alpine" ? 0x291600 : 0xfff8ea,
      );
      rim.material.linewidth = dark ? 9 : 6;
      rim.material.opacity = dark ? 0.38 : 0.84;
      ghost.material.color.copy(line.material.color);
    }
    current = settings;
    ghost.visible = mode === "Ghosted";
    line.material.depthTest = rim.material.depthTest =
      mode !== "Always visible";
    draw();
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
    setPhoto: (image: HTMLCanvasElement) => {
      photo.map = new T.CanvasTexture(image);
      photo.map.colorSpace = T.SRGBColorSpace;
      photo.needsUpdate = true;
      draw();
    },
    dispose() {
      observer.disconnect();
      cancelAnimationFrame(pending);
      controls.dispose();
      for (const geo of [wall.geometry, trees.geometry, geometry, lineGeo])
        geo.dispose();
      for (const material of [
        wall.material,
        trees.material,
        line.material,
        ghost.material,
        rim.material,
        clay,
        topo,
        forest,
        photo,
        night,
      ])
        material.dispose();
      photo.map?.dispose();
      trees.dispose();
      sun.shadow.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}
