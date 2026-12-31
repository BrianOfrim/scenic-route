export const presets = {
  Ghibli:
    "Repaint the entire scene as a luminous hand-painted Studio Ghibli landscape background. Use opaque gouache with fine pencil contours, layered cel-painted forms, sunlit yellow-green foliage, deep blue-green shadows and luminous turquoise water. Soft patches of sunlight move across the terrain. Give distant details a delicate misty blue wash and nearby textures small expressive brush marks. Preserve the actual season and geography. No photographic textures, characters or fantasy landmarks.",
  "Animal Crossing":
    "Animal Crossing-inspired cozy countryside landscape. Rebuild the entire image as a charming polished 3D life-sim scene. Round puffy green trees, softly bevelled grass terraces with tiny triangular leaf patterns, scalloped sandy shorelines, sparkling aqua water with little white ripples, smooth toy-like rocks. Where buildings exist, use miniature cottages and shops with candy-coloured roofs and softly rounded corners. Cheerful spring greens, peach and butter yellow, soft ambient occlusion, clear sunny daylight. Follow the geography exactly. Keep houses and vegetation in scale. No characters, icons, UI or added landmarks.",
  "1930s WPA":
    "Redraw the entire landscape as the illustration for a 1930s WPA Federal Art Project national park poster. Hand-pulled silkscreen on warm cream stock. Bold, beautifully simplified interlocking silhouettes. Low golden sunlight cuts sweeping angular shadows across the land. Use honey ochre and burnt sienna for sunlit planes, deep petrol blue for shadows, dark spruce and olive for clustered trees, luminous emerald jade for water with a few horizontal slivers of reflected light. Carve out highlights in unprinted ivory. Group buildings into rhythmic blocks of tiny roof planes. Use crisp hand-drawn edges, sparse ink grain and flat spot colours throughout. Eliminate photographic detail and gradients. Full bleed artwork without lettering, logos, frames or badges.",
  "AI Diorama":
    "A macro photograph of an exquisite handcrafted museum landscape diorama. Rebuild everything in three dimensions as a physical miniature. Hand-carved painted plaster relief, finely weathered rock, plush green model railway flocking, tiny clusters of moss and scale trees, fine gravel, still satin resin water with clean natural shores. Where present, build tiny architectural models with individual roofs and recessed streets. Preserve the actual vegetation and season. Keep details proportional to the geographic scale, distant forests as fine textured masses. Warm raking studio daylight, crisp contact shadows, subtle optical focus falloff at the far edge. Edge to edge terrain, no visible plinth or table. Completely replace photographic textures with this medium.",
  "Cut Paper":
    "Turn the entire landscape into a bold hand-cut paper collage. Use large interlocking shapes scissored from matte coloured paper, with visibly uneven edges, tiny exposed white fibres and a few lifted corners casting short shadows. Limit the palette to midnight blue, turquoise, pine green, coral, blush pink and ivory. Cut water from a single sheet of turquoise. Build woodland from overlapping scalloped silhouettes, slopes from angular facets and streets from slender ivory strips with tiny geometric roof cutouts. Keep every major boundary aligned. Simplify small details dramatically. Flat solid colours throughout, no photographic texture, gradients or contour bands.",
  "Paper Relief":
    "Photograph of a tactile handmade layered paper sculpture. Strong simplified shapes of heavyweight sage, fern, pale peach and pale cream card. Recessed teal water. Raised scalloped tiers of vegetation, crisp cut edges, narrow directional cast shadows, tactile paper fibres under soft studio light. Completely replace photographic textures with this medium.",
  "Architectural Illustration":
    "Meticulous architectural field sketch. Razor fine sepia technical pen strokes on warm white paper, precise crosshatching, tiny roof planes where present. Lively spare transparent washes in pale ochre, celadon, and sky blue. Lots of white paper, exquisitely drawn fine detail. Completely replace photographic textures with this medium.",
};

export type ArtStyle = keyof typeof presets;
export const formats = {
  "3:4": [1152, 1536],
  "2:3": [1024, 1536],
  "1:1": [1536, 1536],
  "3:2": [1536, 1024],
} as const;
export type Format = keyof typeof formats;
export type StatSettings = {
  ids: string[];
  units: "metric" | "imperial";
  locationMode: "place" | "coordinates";
  date: string | null;
  sport: string | null;
  distanceMeters: number | null;
  people: string | null;
  caption?: string;
};

export type Finish = {
  statSettings?: StatSettings;
  title: string;
  subtitle: string;
  stats: string;
  placement: "Auto" | "Top" | "Bottom" | "Hidden";
  line: number;
  color?: string;
  showRoute: boolean;
  showMarkers?: boolean;
};
export type Perspective = {
  version: 1;
  style: ArtStyle;
  format: Format;
  finish: Finish;
  camera: {
    endpoints?: Endpoints;
    position: number[];
    target: number[];
    height: number;
    visibility: "Ghosted" | "Natural" | "Always visible";
    crop: number[];
    revision: string;
    center: number[];
    span: number;
  };
};

export function titlePosition(
  data: Uint8ClampedArray,
  width: number,
  height: number,
) {
  let top = 0,
    bottom = 0;
  for (let i = 3; i < width * Math.floor(height * 0.22) * 4; i += 4) {
    top += data[i];
    bottom += data[data.length - 1 - (i - 3)];
  }
  return top <= bottom ? "Top" : "Bottom";
}

const escape = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
// One overlay for the browser preview and server-side PNG. The image provider
// never receives the activity title, stats or the route.
export function lettering(
  f: Finish,
  width: number,
  height: number,
  auto: "Top" | "Bottom",
) {
  if (f.placement === "Hidden") return "";
  const lines = [f.title.trim(), f.subtitle.trim(), f.stats.trim()]
    .map((text, i) => ({ text, i }))
    .filter((x) => x.text);
  if (!lines.length) return "";
  const top = (f.placement === "Auto" ? auto : f.placement) === "Top";
  const unit = Math.min(width, height),
    pad = unit * 0.045;
  const sizes = lines.map(({ text, i }) =>
    Math.min(
      unit * (i === 0 ? 0.06 : 0.025),
      (width - 2 * pad) / Math.max(1, text.length * 0.68),
    ),
  );
  const block = sizes.reduce((a, b) => a + b * 1.35, 0);
  let y = top ? pad : height - pad - block;
  const labels = lines.map(({ text, i }, j) => {
    const size = sizes[j];
    y += size;
    const el =
      '<text x="' +
      pad +
      '" y="' +
      y +
      '" font-family="' +
      (i ? "sans-serif" : "serif") +
      '" font-size="' +
      size +
      '" font-weight="bold" fill="#fffbed">' +
      escape(text) +
      "</text>";
    y += size * 0.35;
    return el;
  });
  const h = block + 3 * pad;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><defs><linearGradient id="shade" x1="0" x2="0" y1="${top ? 0 : 1}" y2="${top ? 1 : 0}"><stop stop-color="#091c20" stop-opacity=".84"/><stop offset="1" stop-color="#091c20" stop-opacity="0"/></linearGradient></defs><rect y="${top ? 0 : height - h}" width="${width}" height="${h}" fill="url(#shade)"/>${labels.join("")}</svg>`;
}

type Endpoint = [number, number] | null;
export type Endpoints = [Endpoint, Endpoint];

export function endpointDots(
  finish: Finish,
  endpoints: Endpoints | undefined,
  width: number,
  height: number,
) {
  if (!finish.showRoute || !finish.showMarkers || !endpoints) return [];
  const [start, end] = endpoints;
  const radius = Math.min(width, height) * 0.012;
  const dot = ([x, y]: [number, number], fill: string, scale = 1) => ({
    cx: x * width,
    cy: y * height,
    r: radius * scale,
    fill,
    stroke: "#fff",
    strokeWidth: radius * 0.23,
  });
  if (
    start &&
    end &&
    Math.hypot((start[0] - end[0]) * width, (start[1] - end[1]) * height) <
      radius * 2.25
  ) {
    return [dot(start, "#c9a227", 1.35), dot(start, "#2f9e44", 0.7)];
  }
  return [
    ...(start ? [dot(start, "#2f9e44")] : []),
    ...(end ? [dot(end, "#111111")] : []),
  ];
}
