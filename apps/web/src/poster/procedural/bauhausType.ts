import type { TitleBlock } from "./titleLayouts";
import { escapeText } from "./map";

// Geometric lowercase on a 20-unit em. Reuse the same circle and arch across letters.
const bowl = "M10 -5a5 5 0 1 1 -10 0a5 5 0 1 1 10 0Z";
const arch = "M0 0v-5a5 5 0 0 1 10 0v5";
const glyphs: Record<string, [number, string]> = {
  a: [10, bowl + "M10 -5V1"], b: [10, bowl + "M0 -5V-16"],
  c: [9, "M8.8 -8.25a5 5 0 1 0 0 6.5"], d: [10, bowl + "M10 -5V-16"],
  e: [10, "M0 -5H10a5 5 0 1 0 -1.1 3.1"], f: [7, "M1 1V-11a4 4 0 0 1 4 -4h2M-1 -9H7"],
  g: [10, bowl + "M10 -5V0a5 5 0 0 1 -9 3"], h: [10, arch + "M0 -5V-16"],
  i: [0, "M0 -11V1M0 -16V-13.4"], j: [3, "M3 -11V1a4 4 0 0 1 -4 4M3 -16V-13.4"],
  k: [9, "M0 -16V1M9 -10.7L0 -4L4 -7L9 0.6"], l: [0, "M0 -16V1"],
  m: [16, "M0 1V-6a4 4 0 0 1 8 0V1M8 -6a4 4 0 0 1 8 0V1"],
  n: [10, arch], o: [10, bowl], p: [10, bowl + "M0 -5V6"], q: [10, bowl + "M10 -5V6"],
  r: [6, "M0 1V-5a5 5 0 0 1 5 -5H6"], s: [8, "M7.8 -8.3C6 -11 0 -10.6 0 -7.7S8 -5.9 8 -2.5S1 -0.1 0 -1.9"],
  t: [7, "M1 -15V-4a4 4 0 0 0 4 4H7M-1 -10H7"],
  u: [10, "M0 -11V-5a5 5 0 0 0 10 0V-11"], v: [10, "M0 -10.8L5 0L10 -10.8"],
  w: [16, "M0 -11V-4a4 4 0 0 0 8 0V-11M8 -4a4 4 0 0 0 8 0V-11"],
  x: [9, "M0 -10.6L9 0.6M9 -10.6L0 0.6"], y: [10, "M0 -10.8L5 0M10 -10.8L2.5 5.5"],
  z: [9, "M-1 -10H9L0 0H10"], " ": [3, ""], "-": [7, "M0 -5H7"],
};

export const geometricTitle = (text: string) => /^[a-z -]+$/.test(text);
const advance = (c: string) => glyphs[c][0] + 4;
const lineWidth = (text: string) => Array.from(text).reduce((n, c) => n + advance(c), 0);
export const measureGeometric = (text: string) => lineWidth(text) * 80 / 20;

export function bauhausHeading(block: TitleBlock) {
  const geometric = block.lines.every(geometricTitle);
  return block.lines.map((line, index) => {
    const y = block.firstBaseline + index * block.leading;
    // Keep accented names, other scripts and punctuation intact with the system sans.
    if (!geometric) return `<text text-anchor="${block.anchor}" x="${block.x}" y="${y}" font-size="${block.size}" font-weight="700" letter-spacing="${-0.03 * block.size}">${escapeText(line)}</text>`;
    const width = lineWidth(line);
    let x = 2 - (block.anchor === "middle" ? width / 2 : block.anchor === "end" ? width : 0);
    const paths = Array.from(line, c => {
      const path = glyphs[c][1];
      const element = path ? `<path transform="translate(${x},0)" d="${path}"/>` : "";
      x += advance(c);
      return element;
    });
    return `<g aria-label="${escapeText(line)}" transform="translate(${block.x},${y}) scale(${block.size / 20})" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round" fill="none">${paths.join("")}</g>`;
  }).join("");
}
