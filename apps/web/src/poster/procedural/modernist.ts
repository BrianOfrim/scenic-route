import { escapeText, posterSvg, prepareMap, type Captions, type MapInput } from "./map";

export const palettes = {
  studio: { paper: "#f6efdb", ink: "#34322e", water: "#494846", cover: "#b99b45", route: "#b83e23" },
  pool: { paper: "#f3ead5", ink: "#303332", water: "#76bfc3", cover: "#c7ba95", route: "#202a2c" },
  cobalt: { paper: "#faf3e3", ink: "#073c94", water: "#073c94", cover: "#bfcada", route: "#e13d25" },
  "de-stijl": { paper: "#faf9f2", ink: "#191a18", water: "#2349a0", cover: "#edba21", route: "#bd2923" },
  ember: { paper: "#ffe6c8", ink: "#45281e", water: "#b55b31", cover: "#f0b51f", route: "#981f12" },
  "light-rising": { paper: "#404854", ink: "#e8eff3", water: "#93b6d2", cover: "#a1a3a6", route: "#ffe54b" },
  "green-proof": { paper: "#f5f5e9", ink: "#19392e", water: "#8db89b", cover: "#599567", route: "#005232" },
};
export type Palette = keyof typeof palettes;
export const proceduralPaletteNames: Record<Palette, string> = {
  studio: "Studio", pool: "Pool", cobalt: "Cobalt", "de-stijl": "De Stijl", ember: "Ember",
  "light-rising": "Light Rising", "green-proof": "Green Proof",
};

// Projection and path serialization are shared across every palette and title layout in a batch.
export function prepareModernist(input: MapInput) {
  const { pathsFor, track, markers, print } = prepareMap(input);
  function layer(keys: string[], ink: keyof typeof palettes.studio, strokeWidth = 0, opacity = 1, studioOpacity = opacity) {
    const content = pathsFor(keys);
    return (palette: Palette) => {
      const color = palettes[palette][ink];
      return `<g fill="${strokeWidth ? "none" : color}" fill-rule="evenodd" stroke="${strokeWidth ? color : "none"}" stroke-width="${strokeWidth}" opacity="${palette === "studio" ? studioOpacity : opacity}">${content}</g>`;
    };
  }
  const layers = [
    layer(["urban"], "cover", 0, 0.14),
    layer(["farmland", "vegetation", "rock", "beaches"], "cover", 0, 0.35),
    layer(["forest", "parks", "wetlands", "cemeteries"], "cover", 0, 0.55, 0.9),
    layer(["glaciers"], "water", 0, 0.32),
    layer(["ocean", "riverAreas", "water"], "water"),
    layer(["coastline", "waterways"], "water", 1.6),
    layer(["cliffs"], "ink", 1.2, 0.6),
    layer(["paths", "rail", "streets"], "ink", 0.85, 0.44),
    layer(["roads"], "ink", 1.35, 0.72),
  ];
  return (palette: Palette, captions: Captions) => {
    const p = palettes[palette];
    const elements = layers.map(render => render(palette));
    // Keep a narrow paper keyline under the route where it crosses dark features.
    elements.push(`<g fill="none" stroke-linejoin="round" stroke-linecap="round"><path stroke="${p.paper}" stroke-width="7" d="${track}"/><path stroke="${p.route}" stroke-width="4.8" d="${track}"/></g>`);
    for (const [x, y] of markers) {
      elements.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5.5" stroke="${p.paper}" stroke-width="2" fill="${p.route}"/>`);
    }
    if (captions.design) return print(captions, p, elements.join(""));
    return composePoster(captions, p, elements.join(""));
  };
}

export function renderModernist(input: MapInput & Captions & { palette: Palette }) {
  return prepareModernist(input)(input.palette, input);
}

function composePoster(input: Captions, p: typeof palettes[Palette], map: string) {
  const words = input.title.trim().split(/\s+/);
  const lines = [words.join(" ")];
  if (!input.titleBlock && lines[0].length > 21 && words.length > 1) {
    let split = 1;
    while (split + 1 < words.length && Math.abs(words.slice(0, split + 1).join(" ").length - lines[0].length / 2)
      < Math.abs(words.slice(0, split).join(" ").length - lines[0].length / 2)) split++;
    lines.splice(0, 1, words.slice(0, split).join(" "), words.slice(split).join(" "));
  }
  function label(value: string, y: number, size: number, weight: number) {
    // Conservative width estimate for wider capitals and non-Latin scripts.
    const ems = Array.from(value).reduce((n, c) => n + (/[MW@]|[^\u0000-\u024f]/u.test(c) ? 1 : /[ilI .,'·]/.test(c) ? 0.32 : /[A-Z]/.test(c) ? 0.78 : 0.58), 0);
    return `<text x="400" y="${y}" font-size="${Math.min(size, 710 / Math.max(1, ems)).toFixed(2)}" font-weight="${weight}">${escapeText(value)}</text>`;
  }
  const block = input.titleBlock;
  const heading = block ? `<g text-anchor="${block.anchor}" transform="translate(${block.x},0)">
${block.lines.map((line, index) => `<text x="0" y="${block.firstBaseline + index * block.leading}" font-size="${block.size}" font-weight="700">${escapeText(line)}</text>`).join("")}
<g transform="translate(-400,0)">${label(input.subtitle, block.subtitleBaseline, 21, 600)}</g></g>` : `${lines.map((s, i) => label(s, lines.length === 1 ? 113 : 80 + i * 56, lines.length === 1 ? 70 : 58, 800)).join("")}
${label(input.subtitle, lines.length === 1 ? 156 : 174, 23, 600)}`;
  return posterSvg(input, p.paper, p.ink, heading, map, label(input.location, 1157, 22, 600));
}
