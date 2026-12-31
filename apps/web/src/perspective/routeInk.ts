import { regionalStrength } from "./routeScale";

type Finish = "flat" | "paint" | "gloss" | "metal" | "fold" | "lift" | "double";
export type Treatment = {
  name: string;
  description: string;
  color: string;
  edge: string;
  radius: number;
  outer: number;
  finish: Finish;
};

function line(
  name: string,
  description: string,
  color: string,
  edge: string,
  radius: number,
  outer: number,
  finish: Finish,
): Treatment {
  return { name, description, color, edge, radius, outer, finish };
}

export const treatments = {
  Ghibli: [
    line("Poppy", "Painted ivory edge", "#e94230", "#fff5d9", 3, 4.9, "paint"),
    line(
      "Sky blue",
      "Deep blue casing",
      "#68f1fc",
      "#112f53",
      3.2,
      5.3,
      "flat",
    ),
    line("Plum", "Fine cream keyline", "#742351", "#ffebbe", 2.4, 4, "flat"),
  ],
  "Animal Crossing": [
    line(
      "Tangerine",
      "Wide white border",
      "#ff7320",
      "#fffdf4",
      3.9,
      6.5,
      "gloss",
    ),
    line(
      "Candy pink",
      "Plum edge and white trim",
      "#ff5890",
      "#591d43",
      3.3,
      5,
      "double",
    ),
    line("Mint", "Raised teal trim", "#6bffcb", "#094f55", 3.5, 5.9, "gloss"),
  ],
  "1930s WPA": [
    line("Vermilion", "Cream keyline", "#dc3118", "#fff2cc", 3.4, 5.4, "flat"),
    line("Ivory", "Dark petrol casing", "#fff1cf", "#0c3440", 3, 5.4, "flat"),
    line(
      "Midnight",
      "Ochre double rule",
      "#102e3a",
      "#f8b942",
      2.8,
      4.6,
      "double",
    ),
  ],
  "AI Diorama": [
    line(
      "Signal red",
      "Raised enamel",
      "#ff3820",
      "#72190e",
      3.8,
      4.6,
      "gloss",
    ),
    line(
      "Glacier",
      "Bright blue inlay",
      "#55edff",
      "#123649",
      3.4,
      5.3,
      "gloss",
    ),
    line("Brass", "Metallic bevel", "#ffbf53", "#4a291b", 3.6, 5.1, "metal"),
  ],
  "Cut Paper": [
    line("Crimson", "Cut ivory backing", "#c71942", "#fff6dd", 3.5, 5, "lift"),
    line(
      "Marigold",
      "Midnight backing",
      "#ffaf19",
      "#092b42",
      3.9,
      5.6,
      "lift",
    ),
    line(
      "Ivory",
      "Pine green double cut",
      "#fff1ce",
      "#063b39",
      3.1,
      5.3,
      "double",
    ),
  ],
  "Paper Relief": [
    line(
      "Burnt orange",
      "Raised paper ribbon",
      "#dc501b",
      "#fff1cb",
      3.6,
      5.1,
      "lift",
    ),
    line("Deep teal", "Cream bevel", "#00515b", "#fff8df", 3.3, 5.2, "lift"),
    line(
      "Rose",
      "Burgundy folded edge",
      "#ff96a6",
      "#69233e",
      3.5,
      5.4,
      "fold",
    ),
  ],
  "Architectural Illustration": [
    line(
      "Prussian blue",
      "Fine ivory halo",
      "#103e66",
      "#fffbed",
      2.2,
      3.7,
      "flat",
    ),
    line(
      "Carmine",
      "Dry ink on paper",
      "#b11731",
      "#fff0ce",
      2.9,
      4.1,
      "paint",
    ),
    line(
      "Graphite",
      "White drafting line",
      "#fffefa",
      "#262a35",
      2.5,
      4.7,
      "flat",
    ),
  ],
};
const clamp = (v: number) => Math.max(0, Math.min(1, v));
const rgb = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

// Capture and ink share the same Alpine palette. The red channel separates
// the antialiased yellow stroke from the brown casing, even on ghost dashes.
export const alpineLine = 0xffec36;
export const alpineRim = 0x291600;
export const artworkSize = 1536;
export const strokeWidth = 3.4;

// Recover the stroke centre from the captured raster. A wide, glossy finish
// magnifies variations in mask thickness, especially at overlapping bends.
function regionalDistances(
  coverage: Float32Array,
  stride: number,
  distance: Float32Array,
  passes: number,
) {
  const offsets = [
    -stride,
    1 - stride,
    1,
    stride + 1,
    stride,
    stride - 1,
    -1,
    -stride - 1,
  ];
  const spine = new Uint8Array(coverage.length);
  const points: number[] = [];
  for (let i = 0; i < coverage.length; i++) {
    if (coverage[i] < 0.1) continue;
    // Fall back to the mask for unusually dense images. Bound graph memory
    // independently of the dimensions of the submitted PNG.
    if (points.length >= 160_000) return false;
    spine[i] = 1;
    points.push(i);
  }
  // Zhang-Suen thinning preserves endpoints and connected components.
  // The source line is ~5px wide, so bound work even on malformed masks.
  for (let pass = 0; pass < 16; pass++) {
    const remove: number[] = [];
    for (const i of points) {
      if (!spine[i]) continue;
      let count = 0,
        transitions = 0;
      for (let k = 0; k < 8; k++) {
        const here = spine[i + offsets[k]];
        count += here;
        if (!here && spine[i + offsets[(k + 1) % 8]]) transitions++;
      }
      if (count < 2 || count > 6 || transitions !== 1) continue;
      const n = spine[i - stride],
        s = spine[i + stride],
        e = spine[i + 1],
        w = spine[i - 1];
      if (pass % 2 ? n * w * (e + s) : s * e * (n + w)) continue;
      remove.push(i);
    }
    for (const i of remove) spine[i] = 0;
    if (!remove.length && pass % 2) break;
  }
  const centres = points.filter((i) => spine[i]);
  if (!centres.length || centres.length > 40_000) return false;
  // Skip redundant diagonal edges at right-angle pixel steps.
  const nodes = centres.map((i) => ({
    x: i % stride,
    y: Math.floor(i / stride),
    i,
    links: offsets
      .filter(
        (o, k) =>
          spine[i + o] &&
          (!(k % 2) ||
            (!spine[i + offsets[k - 1]] && !spine[i + offsets[(k + 1) % 8]])),
      )
      .map((o) => i + o),
  }));
  const byId = new Map(nodes.map((p) => [p.i, p]));
  // A tiny spur inside a sharp corner is a skeletonization artefact.
  // Only trim dead ends shorter than the original line width at a fork.
  for (const node of nodes) {
    if (node.links.length !== 1) continue;
    const branch = [node];
    let prev = node,
      tip = byId.get(node.links[0])!;
    while (tip.links.length === 2 && branch.length < 5) {
      branch.push(tip);
      const next = byId.get(
        tip.links[0] === prev.i ? tip.links[1] : tip.links[0],
      )!;
      prev = tip;
      tip = next;
    }
    if (tip.links.length > 2 && branch.length < 5) {
      tip.links = tip.links.filter((i) => i !== prev.i);
      for (const p of branch) byId.delete(p.i);
    }
  }
  const runs = nodes.filter((p) => byId.has(p.i));
  const edges = runs.map((p) => p.links.map((i) => byId.get(i)!));
  // Diffuse coordinates along each run, keeping endpoints and junctions
  // anchored. Never average across separate tracks or hidden sections.
  const next = new Float64Array(runs.length * 2);
  for (let pass = 0; pass < passes; pass++) {
    for (let k = 0; k < runs.length; k++) {
      if (edges[k].length !== 2) continue;
      const p = runs[k],
        [a, b] = edges[k];
      next[2 * k] = (a.x + 2 * p.x + b.x) / 4;
      next[2 * k + 1] = (a.y + 2 * p.y + b.y) / 4;
    }
    for (let k = 0; k < runs.length; k++) {
      if (edges[k].length !== 2) continue;
      const p = runs[k];
      p.x = next[2 * k];
      p.y = next[2 * k + 1];
    }
  }
  // Rasterize the smoothed segments at a constant radius.
  const radius = (strokeWidth * artworkSize) / 2000;
  for (let k = 0; k < runs.length; k++) {
    const a = runs[k];

    for (const b of edges[k].length ? edges[k] : [a]) {
      if (b.i < a.i) continue;
      const dx = b.x - a.x,
        dy = b.y - a.y,
        len2 = dx * dx + dy * dy || 1;
      const r = a === b ? coverage[a.i] - 0.5 : radius;
      for (
        let y = Math.floor(Math.min(a.y, b.y)) - 8;
        y <= Math.ceil(Math.max(a.y, b.y)) + 8;
        y++
      )
        for (
          let x = Math.floor(Math.min(a.x, b.x)) - 8;
          x <= Math.ceil(Math.max(a.x, b.x)) + 8;
          x++
        ) {
          const u = x - a.x,
            v = y - a.y,
            t = clamp((u * dx + v * dy) / len2);
          const i = y * stride + x;
          distance[i] = Math.min(
            distance[i],
            Math.sqrt((u - t * dx) ** 2 + (v - t * dy) ** 2) - r,
          );
        }
    }
  }
  return true;
}

function maskDistances(
  coverage: Float32Array,
  distance: Float32Array,
  stride: number,
  pad: number,
  width: number,
  height: number,
) {
  // Measure distance from the existing stroke edge once per camera capture.
  // Only a narrow band around the line is needed for outlines and shadows.
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = (y + pad) * stride + x + pad;
      const a = coverage[i];
      if (!a) continue;
      if (a === 1) {
        let inside = 5;
        for (let dy = -4; dy <= 4; dy++)
          for (let dx = -4; dx <= 4; dx++) {
            const v = coverage[i + dy * stride + dx];
            if (v < 1)
              inside = Math.min(inside, Math.sqrt(dx * dx + dy * dy) + v - 0.5);
          }
        distance[i] = -inside;
        if (
          coverage[i + 1] === 1 &&
          coverage[i - 1] === 1 &&
          coverage[i + stride] === 1 &&
          coverage[i - stride] === 1
        )
          continue;
      } else distance[i] = 0.5 - a;
      for (let dy = -pad; dy <= pad; dy++)
        for (let dx = -pad; dx <= pad; dx++) {
          const j = i + dy * stride + dx;
          if (!coverage[j])
            distance[j] = Math.min(
              distance[j],
              Math.sqrt(dx * dx + dy * dy) + 0.5 - a,
            );
        }
    }
}

export function routeField(
  {
    data,
    width,
    height,
  }: {
    data: Uint8ClampedArray;
    width: number;
    height: number;
  },
  meters = 0,
) {
  // Pad each row so a line clipped at one edge cannot wrap to the other.
  const pad = 8,
    stride = width + 2 * pad;
  const coverage = new Float32Array(stride * (height + 2 * pad));
  const distance = new Float32Array(coverage.length).fill(20);
  const active: number[] = [];
  const rim = alpineRim >>> 16,
    span = (alpineLine >>> 16) - rim;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const p = 4 * (y * width + x);
      // Unpremultiplying antialiased rim pixels can round their red channel
      // up by a few levels. Expanding even a faint speck produces a full nub.
      const amount = (clamp((data[p] - rim) / span) * data[p + 3]) / 255;
      coverage[(y + pad) * stride + x + pad] = amount < 0.02 ? 0 : amount;
    }
  const passes = Math.round(32 * regionalStrength(meters));
  if (!passes || !regionalDistances(coverage, stride, distance, passes)) {
    maskDistances(coverage, distance, stride, pad, width, height);
  }
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      if (distance[(y + pad) * stride + x + pad] < 7)
        active.push(y * width + x);
    }
  // Smooth the distance field before shading. A small binomial filter keeps
  // straight edges in place and removes stair steps from the bevel normals.
  // Reuse the coverage buffer now that the mask has been decoded.
  for (const p of active) {
    const i = (Math.floor(p / width) + pad) * stride + (p % width) + pad;
    if (distance[i] <= 5) {
      // A lone subsample at a clipped end has no neighbouring stroke to
      // average with. Preserve its coverage instead of erasing it.
      if (
        distance[i] <= 0.5 &&
        distance[i - 1] >= 0.5 &&
        distance[i + 1] >= 0.5 &&
        distance[i - stride] >= 0.5 &&
        distance[i + stride] >= 0.5
      ) {
        coverage[i] = distance[i];
        continue;
      }
      let sum = 0;
      for (let dy = -2; dy <= 2; dy++) {
        const j = i + dy * stride;
        const row =
          distance[j - 2] +
          4 * distance[j - 1] +
          6 * distance[j] +
          4 * distance[j + 1] +
          distance[j + 2];
        sum += row * (dy === 0 ? 6 : Math.abs(dy) === 1 ? 4 : 1);
      }
      coverage[i] = sum / 256;
    }
  }
  for (const p of active) {
    const i = (Math.floor(p / width) + pad) * stride + (p % width) + pad;
    if (distance[i] <= 5) distance[i] = coverage[i];
  }
  return { width, height, pad, stride, distance, active };
}

export function routePixels(
  field: ReturnType<typeof routeField>,
  t: Treatment,
  color = t.color,
) {
  const { width, height, pad, stride, distance: d, active } = field;
  const pixels = new Uint8ClampedArray(width * height * 4);
  const core = rgb(color),
    edge = rgb(t.edge),
    ivory = [255, 246, 214];
  const { finish, radius, outer } = t;
  const bevel = finish === "gloss" || finish === "metal";
  const lifted = bevel || finish === "lift" || finish === "fold";
  const baseRadius = (strokeWidth * artworkSize) / 2000;
  for (const p of active) {
    const x = p % width,
      y = Math.floor(p / width),
      i = (y + pad) * stride + x + pad;
    const grain = Math.sin(p * 78.233) * 43758.5453;
    const noise = grain - Math.floor(grain) - 0.5;
    const dist = d[i] + baseRadius;
    const fill = clamp(radius + 0.5 - dist),
      trim = clamp(outer + 0.5 - dist);
    const alpha = finish === "double" ? clamp(outer + 1.85 - dist) : trim;
    const shade = lifted
      ? 0.44 * clamp((outer - 1.1 - d[i - 3 * stride - 2]) / 3)
      : 0;
    const opacity = alpha + shade * (1 - alpha);
    if (!opacity) continue;
    // Light the raised finishes from the upper left using the local slope.
    const normal =
      (d[i + 1] - d[i - 1] + 1.6 * (d[i + stride] - d[i - stride])) * 0.26;
    const light = bevel
      ? clamp(-normal) * 0.48 + clamp(1 - Math.abs(dist - 1.2)) * 0.12
      : 0;
    const shadow = bevel ? clamp(normal) * 0.38 : 0;
    const texture =
      finish === "paint" ? 1 + 0.2 * noise : lifted ? 1 + noise * 0.055 : 1;
    const band =
      finish === "metal"
        ? 0.19 * Math.sin(0.045 * x + 0.032 * y)
        : finish === "fold"
          ? 0.1 * Math.sign(Math.sin(0.045 * x - 0.032 * y))
          : 0;
    for (let k = 0; k < 3; k++) {
      const ink = core[k] * (1 - shadow + band) + (255 - core[k]) * light;
      const v =
        (fill * ink + (trim - fill) * edge[k] + (alpha - trim) * ivory[k]) *
        texture;
      pixels[4 * p + k] = (v + 18 * (opacity - alpha)) / opacity;
    }
    pixels[4 * p + 3] = opacity * 255;
  }
  return pixels;
}
