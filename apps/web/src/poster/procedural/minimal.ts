import { escapeText, posterSvg, prepareMap, type Captions, type MapInput } from "./map";

export const minimalPalettes = {
  red: { paper: "#f7f6f2", route: "#e32a20", water: "#d9dad6", cover: "#dfe2dc" },
  "process-blue": { paper: "#faf9f5", route: "#0065bd", water: "#b6d0da", cover: "#d3e2de" },
  "forest-green": { paper: "#faf9f1", route: "#08723d", water: "#c5d7bf", cover: "#d7e3ce" },
};
type MinimalPalette = keyof typeof minimalPalettes;

function caption(value: string, x: number, y: number, size: number, tracking = 0) {
  if (!value) return "";
  const ems = Array.from(value).reduce((width, c) =>
    width + tracking + (/[il .,'·]/.test(c) ? 0.3 : /[a-z0-9]/.test(c) ? 0.62 : 1), 0);
  const fitted = Math.min(size, 710 / ems);
  return `<text x="${x}" y="${y}" font-size="${fitted.toFixed(2)}" letter-spacing="${(tracking * fitted).toFixed(2)}" font-weight="400">${escapeText(value)}</text>`;
}

export function prepareMinimal(input: MapInput) {
  const { pathsFor, track, markers } = prepareMap(input);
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
    const block = input.titleBlock;
    if (!block) throw new Error("Minimal requires a fitted title.");
    const heading = `<g text-anchor="${block.anchor}">
${block.lines.map((line, index) => `<text x="${block.x}" y="${block.firstBaseline + index * block.leading}" font-size="${block.size}" font-weight="900" letter-spacing="${-0.035 * block.size}">${escapeText(line)}</text>`).join("")}
${caption(input.subtitle, block.x, block.subtitleBaseline, 23)}</g>`;
    const map = `<g fill-rule="evenodd">
<g fill="#888984" opacity="0.05">${urban}</g>
<g fill="${p.cover}" opacity="0.42">${land}</g>
<g fill="${p.cover}">${parks}</g>
<g fill="${p.water}" opacity="0.5">${ice}</g>
<g fill="${p.water}">${water}</g></g>
<g fill="none" stroke-linejoin="round" stroke-linecap="round">
<g stroke="#798789" opacity="0.55" stroke-width="0.9">${rivers}</g>
<g stroke="#616361" opacity="0.43" stroke-width="0.55">${streets}</g>
<g stroke="#535653" opacity="0.62" stroke-width="1.05">${roads}</g>
<path stroke="${p.route}" stroke-width="5" d="${track}"/></g>
${markers.map(([x, y], i) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="6" fill="${i ? p.route : p.paper}" stroke="${i ? p.paper : p.route}" stroke-width="2.5"/>`).join("")}`;
    return posterSvg(input, p.paper, "#353735", heading, map, caption(input.location, 400, 1158, 16, 0.16));
  };
}
