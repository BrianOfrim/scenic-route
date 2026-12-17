import { escapeText, posterSvg, prepareMap, type Captions, type MapInput } from "./map";

const neutral = { ink: "#353735", streets: "#616361", roads: "#535653", rivers: "#798789" };

export const minimalPalettes = {
  red: { ...neutral, paper: "#f7f6f2", route: "#e32a20", water: "#d9dad6", cover: "#dfe2dc" },
  "process-blue": { ...neutral, paper: "#faf9f5", route: "#0065bd", water: "#b6d0da", cover: "#d3e2de" },
  "forest-green": { ...neutral, paper: "#faf9f1", route: "#08723d", water: "#c5d7bf", cover: "#d7e3ce" },
  "international-orange": { ...neutral, paper: "#f7f5ef", route: "#f04b16", water: "#d8d8d3", cover: "#e2e1d9" },
  burgundy: { ...neutral, paper: "#faf6f0", route: "#8c203c", water: "#ddd5d2", cover: "#e8dfd8" },
  ultramarine: { ...neutral, paper: "#f5f5f2", route: "#302cb5", water: "#dadce6", cover: "#e3e5e9" },
  monochrome: { ...neutral, paper: "#fafaf8", route: "#171717", water: "#d9d9d6", cover: "#e6e6e3" },
  midnight: {
    paper: "#191c20", route: "#f4f1e8", water: "#30363d", cover: "#262c32",
    ink: "#f4f1e8", streets: "#969fa8", roads: "#b0b8bf", rivers: "#89939c",
  },
  kraft: {
    paper: "#dec6a0", route: "#211b15", water: "#bba17e", cover: "#cdb48d",
    ink: "#34281d", streets: "#67513d", roads: "#503a28", rivers: "#78634c",
  },
  glacier: {
    paper: "#f4fbfc", route: "#008e92", water: "#cee6ed", cover: "#def0f2",
    ink: "#23383e", streets: "#546e79", roads: "#365361", rivers: "#65939c",
  },
};
type MinimalPalette = keyof typeof minimalPalettes;

export const minimalPaletteNames: Record<MinimalPalette, string> = {
  red: "Red", "process-blue": "Process blue", "forest-green": "Forest green",
  "international-orange": "International Orange", burgundy: "Burgundy", ultramarine: "Ultramarine",
  monochrome: "Monochrome", midnight: "Midnight", kraft: "Kraft", glacier: "Glacier",
};

function caption(value: string, x: number, y: number, size: number, tracking = 0) {
  if (!value) return "";
  const ems = Array.from(value).reduce((width, c) =>
    width + tracking + (/[il .,'·]/.test(c) ? 0.3 : /[a-z0-9]/.test(c) ? 0.62 : 1), 0);
  const fitted = Math.min(size, 710 / ems);
  return `<text x="${x}" y="${y}" font-size="${fitted.toFixed(2)}" letter-spacing="${(tracking * fitted).toFixed(2)}" font-weight="400">${escapeText(value)}</text>`;
}

export function prepareMinimal(input: MapInput) {
  const { pathsFor, track, markers, print } = prepareMap(input);
  const urban = pathsFor(["urban"]);
  const land = pathsFor(["farmland", "vegetation", "rock", "beaches"]);
  const parks = pathsFor(["forest", "parks", "wetlands", "cemeteries"]);
  const ice = pathsFor(["glaciers"]);
  const water = pathsFor(["ocean", "riverAreas", "water"]);
  const rivers = pathsFor(["coastline", "waterways"]);
  const streets = pathsFor(["paths", "streets"]);
  const roads = pathsFor(["roads", "rail", "cliffs"]);

  return (palette: MinimalPalette, input: Captions) => {
    const p = minimalPalettes[palette];
    const map = `<g fill-rule="evenodd">
<g fill="#888984" opacity="0.05">${urban}</g>
<g fill="${p.cover}" opacity="0.42">${land}</g>
<g fill="${p.cover}">${parks}</g>
<g fill="${p.water}" opacity="0.5">${ice}</g>
<g fill="${p.water}">${water}</g></g>
<g fill="none" stroke-linejoin="round" stroke-linecap="round">
<g stroke="${p.rivers}" opacity="0.55" stroke-width="0.9">${rivers}</g>
<g stroke="${p.streets}" opacity="0.43" stroke-width="0.55">${streets}</g>
<g stroke="${p.roads}" opacity="0.62" stroke-width="1.05">${roads}</g>
<path stroke="${p.route}" stroke-width="5" d="${track}"/></g>
${markers.map(([x, y], i) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="6" fill="${i ? p.route : p.paper}" stroke="${i ? p.paper : p.route}" stroke-width="2.5"/>`).join("")}`;
    if (input.design) return print(input, p, map);
    const block = input.titleBlock;
    if (!block) throw new Error("Minimal requires a fitted title.");
    const heading = `<g text-anchor="${block.anchor}">
${block.lines.map((line, index) => `<text x="${block.x}" y="${block.firstBaseline + index * block.leading}" font-size="${block.size}" font-weight="900" letter-spacing="${-0.035 * block.size}">${escapeText(line)}</text>`).join("")}
${caption(input.subtitle, block.x, block.subtitleBaseline, 23)}</g>`;
    return posterSvg(input, p.paper, p.ink, heading, map, caption(input.location, 400, 1158, 16, 0.16));
  };
}
