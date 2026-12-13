import type { TitleBlock } from "./titleLayouts";
import { escapeText, posterSvg, prepareMap, type Captions, type MapInput } from "./map";
import { bauhausHeading } from "./bauhausType";

export const bauhausFrame = { left: 0, top: 192, mapW: 800, mapH: 920, routeFit: 0.91 };
export const bauhausPalettes = {
  primary: { ink: "#201f20", type: "#fffdf6", land: "#ffeb73", cover: "#ffce21", water: "#388bc1", route: "#e52019" },
};

function caption(value: string, y: number, size: number, spacing: number, x = 400, maxWidth = 718, anchor = "middle") {
  if (!value) return "";
  const text = value.toLowerCase();
  const width = Array.from(text).reduce((n, c) => n + spacing + (/[a-z0-9 .·]/.test(c) ? 0.63 : 1), 0);
  const scale = Math.min(size, maxWidth / width);
  return `<text text-anchor="${anchor}" x="${x}" y="${y}" font-size="${scale}" font-weight="700" letter-spacing="${spacing * scale}">${escapeText(text)}</text>`;
}

type Inks = typeof bauhausPalettes.primary;

function compose(input: Captions, block: TitleBlock, p: Inks, map: string) {
  const heading = `<g color="${p.type}" text-anchor="${block.anchor}">${bauhausHeading(block)}</g>`;
  const location = input.location;
  const stats = input.subtitle;
  if (block.layout === "asymmetric") {
    const header = `${heading}${caption(stats, 155, 25, 0.052, 34, 540, "start")}
<rect x="608" width="192" height="192" fill="${p.land}"/>
<circle cx="704" cy="96" r="71" fill="${p.route}"/>
<path d="M608 192L800 0V192Z" fill="${p.water}"/>`;
    const footer = `${caption(location, 1164, 21, 0.157, 32, 544, "start")}
<rect x="608" y="1112" width="64" height="88" fill="${p.land}"/>
<rect x="672" y="1112" width="64" height="88" fill="${p.route}"/>
<rect x="736" y="1112" width="64" height="88" fill="${p.water}"/>`;
    return posterSvg(input, p.ink, p.type, header, map, footer, bauhausFrame);
  }
  if (block.layout === "vertical") {
    const header = `<g transform="translate(0 1160) rotate(-90)">${heading}</g>
<rect x="168" width="632" height="1200" fill="${p.land}"/>
<rect x="168" width="204" height="204" fill="${p.water}"/>
<circle cx="270" cy="102" r="75" fill="${p.route}"/>
<path d="M372 204L576 0V204Z" fill="${p.ink}"/>
<rect x="576" width="224" height="204" fill="${p.route}"/>`;
    const footer = `<g fill="${p.ink}">${caption(stats, 1010, 36, 0.033, 204, 556, "start")}
<rect x="204" y="1044" width="556" height="9"/>
${caption(location, 1116, 23, 0.156, 204, 556, "start")}
<rect x="204" y="1156" width="98" height="12" fill="${p.route}"/></g>`;
    return posterSvg(input, p.ink, p.type, header, map, footer, bauhausFrame,
      "translate(168 204) scale(.79) translate(0 -192)");
  }
  if (block.layout === "exhibition") {
    // Feature a supplied distance when present. Preserve all other stats as given.
    const fields = stats.split(" · ");
    const index = fields.findIndex(field => /^[\d.,]+\s+(km|mi|m|ft)$/i.test(field));
    const [value, unit] = index < 0 ? ["", ""] : fields.splice(index, 1)[0].split(/\s+/);
    const header = `${heading}<rect x="568" width="8" height="224" fill="${p.type}"/>
${value ? caption(value, 87, 76, -0.04, 688, 200) + caption(unit, 125, 24, 0.125, 688) :
      `<circle cx="688" cy="75" r="48" fill="${p.route}"/>`}
<g fill="${p.ink}"><rect x="576" y="150" width="224" height="74" fill="${p.land}"/>
${caption(fields.join(" · "), 196, 23, 0, 688, 202)}</g>`;
    const footer = `<rect y="1144" width="56" height="56" fill="${p.route}"/>
${caption(location, 1181, 21, 0.143, 80, 690, "start")}`;
    return posterSvg(input, p.ink, p.type, header, map, footer, bauhausFrame, "translate(0 32)");
  }
  return posterSvg(input, p.ink, p.type,
    heading + caption(stats, block.subtitleBaseline, 26, 0.055, block.x, 718, block.anchor),
    map, caption(location, 1164, 21, 0.18), bauhausFrame);
}

export function prepareBauhaus(input: MapInput) {
  const { pathsFor, track, markers } = prepareMap(input, bauhausFrame);
  const cover = pathsFor(["urban", "farmland", "vegetation", "rock", "beaches", "parks", "forest", "wetlands", "cemeteries"]);
  const water = pathsFor(["ocean", "water", "riverAreas", "glaciers"]);
  const shoreline = pathsFor(["coastline", "waterways"]);
  const streets = pathsFor(["streets", "paths"]);
  const roads = pathsFor(["roads", "rail", "cliffs"]);

  return (palette: keyof typeof bauhausPalettes, captions: Captions) => {
    const p = bauhausPalettes[palette];
    if (!captions.titleBlock) throw new Error("Bauhaus requires a fitted title.");
    const map = `<rect width="800" height="1200" fill="${p.land}"/>
<g fill-rule="evenodd"><g fill="${p.cover}">${cover}</g><g fill="${p.water}">${water}</g></g>
<g fill="none" stroke-linejoin="round" stroke-linecap="round">
<g stroke="${p.water}" stroke-width="1.6">${shoreline}</g>
<g stroke="${p.ink}" stroke-width="0.58">${streets}</g>
<g stroke="${p.ink}" stroke-width="1.6">${roads}</g>
<path stroke="${p.route}" stroke-width="6.5" d="${track}"/></g>
${markers.map(([x, y], i) => `<g transform="translate(${x.toFixed(1)},${y.toFixed(1)})" fill="${p.type}" stroke="${p.route}" stroke-width="4">${i ? '<rect x="-7" y="-7" width="14" height="14"/>' : '<circle r="7"/>'}</g>`).join("")}`;
    return compose(captions, captions.titleBlock, p, map);
  };
}
