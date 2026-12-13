import { createHash } from "node:crypto";
import sharp from "sharp";
import { escapeText, type Captions, type PrintDesign } from "../../web/src/poster/procedural/map";
import { fitTitle, isPrintLayout, layoutsFor, type PrintLayout, type TitleLayout } from "../../web/src/poster/procedural/titleLayouts";
import type { Theme } from "../../web/src/poster/procedural/themes";
import { measureTitle } from "./proceduralTitle";

// Each submission gets a fresh UUID. Use it to shuffle without changing the
// result on retries, and exhaust every layout before repeating one.
export function batchLayouts(input: { styleId: Theme; title: string; subtitle: string; batchId: string; palettes: string[]; layout?: TitleLayout }) {
  const choices = layoutsFor(input.styleId).filter(layout =>
    (layout !== "exhibition" || input.subtitle) && (layout !== "vertical" || input.title));
  const seed = createHash("sha256").update(input.batchId).digest();
  const remaining: TitleLayout[] = [];
  let previous: TitleLayout | undefined;
  return input.palettes.map((_, index) => {
    if (input.layout) return input.layout;
    if (!remaining.length) remaining.push(...choices);
    const available = remaining.filter(layout => layout !== previous);
    const layout = available[seed[index % seed.length] % available.length];
    remaining.splice(remaining.indexOf(layout), 1);
    previous = layout;
    return layout;
  });
}

const sans = "Helvetica Neue", geometric = "Futura", condensed = "DIN Condensed";
const group = (transform: string, text: string) => `<g transform="${transform}">${text}</g>`;
const rect = (x: number, y: number, w: number, h: number, fill: string) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`;

// Fit the visible ink with the same SVG font fallback as the exported PNG.
// Bound the measurement surface even for a long custom subtitle.
async function label(value: string, face = sans, weight = 400, tracking = 0) {
  const text = escapeText(value);
  const size = Math.min(100, 6000 / Math.max(1, value.length));
  const draw = (fill: string) => `<text text-anchor="start" font-family="${face},Arial,sans-serif" font-size="${size}" font-weight="${weight}" letter-spacing="${size * tracking / 100}" fill="${fill}">${text}</text>`;
  if (!/[^\s\p{Default_Ignorable_Code_Point}]/u.test(text)) return { w: 0, h: 0, at: () => "" };
  const width = Math.ceil(size * value.length * 1.6 + 100);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="210">${group("translate(40 140)", draw("#fff"))}</svg>`;
  const { info } = await sharp(Buffer.from(svg)).trim({ threshold: 1 }).png().toBuffer({ resolveWithObject: true });
  const w = info.width * 100 / size, h = info.height * 100 / size;
  return { w, h, at(x: number, y: number, maxW: number, maxH: number, color: string, ax = 0, ay = 0) {
    const k = Math.min(maxW / w, maxH / h) * 100 / size;
    const left = x + k * (40 + (info.trimOffsetLeft ?? 0) - ax * info.width);
    const top = y + k * (140 + (info.trimOffsetTop ?? 0) - ay * info.height);
    return group(`translate(${left} ${top}) scale(${k})`, draw(color));
  }};
}

type Label = Awaited<ReturnType<typeof label>>;
function stack(lines: Label[], x: number, y: number, w: number, h: number, color: string) {
  const gap = 6;
  const height = lines.reduce((sum, line) => sum + line.h, 0);
  const available = h - gap * (lines.length - 1);
  const k = Math.min(w / Math.max(1, ...lines.map(line => line.w)), available / Math.max(1, height));
  let top = y + (available - k * height) / 2;
  return lines.map(line => {
    const text = line.at(x, top, line.w * k, line.h * k, color);
    top += line.h * k + gap;
    return text;
  }).join("");
}

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(c => c <= 0.04 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.05 + 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function frame(left: number, top: number, mapW: number, mapH: number, round = false) {
  return { left, top, mapW, mapH, round, routeFit: round ? 0.94 : 0.9 };
}

async function arcTitle(title: string) {
  const chars = Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(title.toUpperCase()), s => s.segment);
  const glyphs = new Map<string, Label>();
  for (const c of new Set(chars)) glyphs.set(c, await label(c, geometric, 700));
  const widths = chars.map(c => c === " " ? 38 : glyphs.get(c)!.w + 9);
  const total = widths.reduce((a, b) => a + b, 0);
  const radius = 353, scale = Math.min(0.84, 2.38 * radius / Math.max(1, total));
  return (ink: string) => {
    let pos = -total * scale / 2;
    return chars.map((c, i) => {
      const glyph = glyphs.get(c)!;
      const angle = (pos + widths[i] * scale / 2) / radius;
      pos += widths[i] * scale;
      return group(`translate(400 554) rotate(${angle * 180 / Math.PI})`,
        glyph.at(0, -radius, glyph.w * scale, glyph.h * scale, ink, 0.5, 1));
    }).join("");
  };
}

async function designFor(layout: PrintLayout, captions: Pick<Captions, "title" | "subtitle" | "location">): Promise<PrintDesign> {
  const { subtitle, location } = captions;
  const title = captions.title.trim().replace(/\s+/g, " ");
  const words = title.split(" ");
  const split = Math.floor(words.length / 2);
  const two = split ? [words.slice(0, split).join(" "), words.slice(split).join(" ")] : words;
  const modern = ["waterline", "staircase", "orbit", "book-jacket"].includes(layout);
  const stats = modern ? await label(subtitle, "Avenir Next", 600, 3) : await label(subtitle);
  const place = modern ? await label(location, "Avenir Next", 700, 6) : await label(location);
  const details = subtitle.split(/\s*·\s*/);
  const distance = details.findIndex(s => /^[\d., ]+\s*(km|mi|m|ft)$/i.test(s));
  const metric = distance >= 0 ? details.splice(distance, 1)[0] : "";
  switch (layout) {
    case "column-grid": {
      const lines = await Promise.all(two.map(s => label(s, sans, 900, -5)));
      const primary = await label(metric || details.shift() || "", sans, 700, -2);
      const other = await label(details.join(" · "));
      return ({ ink }) => ({ frame: frame(34, 241, 732, 925),
        artwork: stack(lines, 34, 33, 475, 160, ink) + primary.at(766, 49, 225, 36, ink, 1)
          + other.at(766, 117, 230, 18, ink, 1) + place.at(766, 154, 235, 19, ink, 1) + rect(34, 222, 732, 2, ink) });
    }
    case "lower-margin": {
      const line = await label(title, sans, 900, -4.6);
      return ({ ink }) => ({ frame: frame(0, 0, 800, 947),
        artwork: line.at(34, 1024, 732, 89, ink, 0, 0.5) + rect(34, 1101, 732, 1.5, ink)
          + stats.at(34, 1144, 345, 21, ink, 0, 0.5) + place.at(766, 1144, 365, 21, ink, 1, 0.5) });
    }
    case "quiet-field": {
      const lines = await Promise.all(two.map(s => label(s, sans, 900, -4.8)));
      const field = frame(0, 0, 800, 898);
      return ({ ink, water, paper }, waterAtBottom) => ({
        frame: field,
        artwork: rect(0, 897, 800, 303, waterAtBottom(field) ? water : paper) + stack(lines, 40, 931, 720, 173, ink)
          + stats.at(40, 1151, 310, 20, ink, 0, 0.5) + place.at(760, 1151, 365, 20, ink, 1, 0.5) });
    }
    case "letterspaced": {
      const line = await label(title.toUpperCase(), sans, 600, 12);
      return ({ ink }) => ({ frame: frame(43, 163, 714, 930),
        artwork: line.at(400, 89, 694, 43, ink, 0.5, 0.5) + place.at(43, 1145, 395, 18, ink, 0, 0.5)
          + stats.at(757, 1145, 285, 18, ink, 1, 0.5) });
    }
    case "staircase": {
      const steps = words.length > 3 ? [words.slice(0, -2).join(" "), ...words.slice(-2)] : words;
      const lines = await Promise.all(steps.map(s => label(s, geometric, 700, -2.8)));
      const step = lines.length === 3 ? 92 : 180, height = 239 / lines.length;
      return ({ ink, route }) => ({ frame: frame(34, 293, 732, 794),
        artwork: lines.map((line, i) => line.at(35 + i * step, 32 + height * i, 730 - i * step, height - 9,
          i === lines.length - 1 ? route : ink)).join("") + stats.at(34, 1144, 297, 23, ink, 0, 0.5)
          + place.at(766, 1144, 364, 21, ink, 1, 0.5) });
    }
    case "orbit": {
      const arc = await arcTitle(title);
      return ({ ink, route }) => ({ frame: frame(68, 222, 664, 664, true),
        artwork: arc(ink) + `<circle cx="400" cy="554" r="332" fill="none" stroke="${ink}" stroke-width="2.5"/>`
          + rect(371, 946, 58, 8, route) + stats.at(400, 1017, 580, 31, ink, 0.5, 0.5)
          + place.at(400, 1096, 644, 23, ink, 0.5, 0.5) });
    }
    case "waterline": {
      const lines = await Promise.all(two.map(s => label(s, geometric, 700, -2)));
      return ({ ink, paper, water }) => {
        const contrast = (color: string) => Math.abs(Math.log(luminance(color) / luminance(water)));
        return { frame: frame(0, 126, 800, 820),
          artwork: place.at(34, 65, 417, 22, ink, 0, 0.5) + stats.at(766, 65, 300, 22, ink, 1, 0.5)
            + rect(0, 945, 800, 255, water) + stack(lines, 34, 961, 732, 209, contrast(ink) > contrast(paper) ? ink : paper) };
      };
    }
    case "book-jacket": {
      const spine = await label(title.toUpperCase(), condensed, 700, 2.5);
      const parts = metric.match(/^(.+?)\s*(km|mi|m|ft)$/i);
      const number = await label(parts?.[1] ?? details.shift() ?? "", geometric, 700, -4);
      const unit = await label(parts?.[2] ?? "", geometric, 700);
      const other = await label(details.join(" · "));
      return ({ ink, paper, route }) => ({ frame: frame(144, 0, 656, 850),
        artwork: rect(0, 0, 144, 1200, ink) + group("translate(0 1164) rotate(-90)", spine.at(564, 72, 1128, 102, paper, 0.5, 0.5))
          + rect(144, 850, 656, 16, route) + number.at(178, 894, metric ? 405 : 580, 144, ink)
          + unit.at(760, 995, 124, 56, ink, 1, 1) + other.at(180, 1081, 550, 23, ink)
          + place.at(180, 1139, 563, 24, ink) });
    }
  }
}

export async function fitPoster(theme: Theme, layout: TitleLayout, captions: Pick<Captions, "title" | "subtitle" | "location">, right: boolean) {
  return isPrintLayout(layout) ? { design: await designFor(layout, captions) }
    : { titleBlock: await fitTitle(captions.title, layout, right, measureTitle, theme) };
}
