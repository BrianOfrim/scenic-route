import { perspectiveStyleLabel } from "../perspective/styleLabel";
import { bauhausPaletteNames, bauhausPalettes } from "./procedural/bauhaus";
import { minimalPaletteNames, minimalPalettes } from "./procedural/minimal";
import { palettes, proceduralPaletteNames } from "./procedural/modernist";

export const AUTO_PALETTE_ID = "auto";

/**
 * Kept in lockstep with TITLE_PHONE_CLAUSE in apps/api/src/posterSpec.ts.
 * Retained for saved presets; current prompt assembly owns title sizing.
 */
export const TITLE_PHONE_CLAUSE =
  "Large display title, clearly readable when the whole poster is viewed on a phone, not a zoomed crop, with the title font at least 8% of the poster width.";

function titleFace(face: string) {
  return face;
}

/** Lettering for stats the rider actually chose. Not a request to invent them. */
function suppliedStats(treatment: string) {
  return `If title-block stats were supplied, set only those ${treatment}. If none were supplied, set no stats line. Do not add a date, distance, duration, elevation, season, sport, or any other word.`;
}

export type ColorMode = "identity" | "canonical" | "open";

export type StylePalette = {
  id: string;
  label: string;
  colors: string[];
};

export type PosterStyle = {
  id: string;
  label: string;
  prompt: string;
  palette: string[];
  typography: string;
  colorMode: ColorMode;
  palettes?: StylePalette[];
  openHint?: string;
};

// Use the renderer catalog for selectable palettes. Preserve the original
// color descriptions for legacy setups and prompt previews.
function printPalettes<T extends string>(
  inks: Record<T, Record<string, string>>, labels: Record<T, string>, descriptions: Partial<Record<T, string[]>>,
): StylePalette[] {
  return (Object.keys(inks) as T[]).map(id => ({
    id, label: labels[id], colors: descriptions[id] ?? Object.values(inks[id]),
  }));
}

export const POSTER_STYLES: PosterStyle[] = [
  {
    id: "swiss",
    label: "Minimal",
    prompt:
      `Swiss modernist map poster: hairline roads, a single accent route, generous negative space, no ornament, no texture beyond a faint paper tooth. Make the title the dominant graphic element: huge ultra-bold geometric grotesk sans serif, with tight but readable tracking, a single clean baseline, and a wide, confident wordmark. When the title block does not fill the available width, left-justify the title and any supplied stats; otherwise use the composition's natural balance. ${suppliedStats("in the same sans serif at a smaller regular weight with middle-dot separators")} Preserve ample blank space around the type; crisp lettering only, with no decorative forms, serifs, outlines, shadows, or small timid title.`,
    palette: ["off-white", "grey", "red"],
    typography: titleFace("huge ultra-bold geometric grotesk title with smaller regular sans for supplied stats only"),
    colorMode: "canonical",
    palettes: printPalettes(minimalPalettes, minimalPaletteNames, {
      red: ["off-white", "grey", "red"],
      "process-blue": ["off-white", "grey", "process-blue"],
      "forest-green": ["off-white", "grey", "forest-green"],
    }),
  },
  {
    id: "modernist",
    label: "Modernist",
    prompt:
      `Mid-century modern graphic poster, 1950s–60s, in the manner of Paul Rand and Saul Bass: surrounding land and water as flat silhouettes preserving their supplied outlines and positions on an open paper ground. The route is one even graphic stroke of uniform weight tracing the given path. No shading, gradients, texture, ornament, or pictorial landscape. Set the title in a bold geometric sans at display size, mixed case, with open tracking. ${suppliedStats("in the same face at a smaller weight with middle-dot separators")} Flat ink only; no serifs, outlines, shadows, or hand lettering.`,
    palette: ["mustard", "charcoal", "cream", "terracotta"],
    typography: titleFace("bold mixed-case geometric sans display title with smaller same-face supplied stats"),
    colorMode: "canonical",
    palettes: printPalettes(palettes, proceduralPaletteNames, {
      studio: ["mustard", "charcoal", "cream", "terracotta"],
      pool: ["turquoise", "sand", "charcoal"],
      cobalt: ["cobalt", "cream", "vermilion"],
    }),
  },
  {
    id: "risograph",
    label: "Risograph",
    prompt:
      "Two-ink risograph print: slight misregistration in background texture only, coarse halftone dots, cheap paper grain. Keep the route geometry and edges exact. The route is the louder ink. Handmade zine energy.",
    palette: ["fluorescent-pink", "teal"],
    typography: titleFace("zine sans"),
    colorMode: "canonical",
    palettes: [
      { id: "pink-teal", label: "Fluorescent pink + teal", colors: ["fluorescent-pink", "teal"] },
      { id: "blue-sunflower", label: "Federal blue + sunflower", colors: ["federal-blue", "sunflower"] },
      { id: "black-red", label: "Black + bright red", colors: ["black", "bright-red"] },
      { id: "burgundy-sky", label: "Burgundy + sky blue", colors: ["burgundy", "sky-blue"] },
    ],
  },
  {
    id: "vintage-topo",
    label: "Vintage topo",
    prompt:
      "Vintage USGS topographic map: dense brown contour lines, tan and sage hypsometric tints, serif labels, neatline and grid ticks, a bold red route overprinted on the sheet. Slightly yellowed paper, lithographic print texture.",
    palette: ["tan", "sage", "sienna", "red"],
    typography: titleFace("engraved serif"),
    colorMode: "identity",
  },
  {
    id: "wpa",
    label: "WPA park",
    prompt:
      "1930s WPA National Park poster: flat bold poster colors, screen-print grain, big stacked title, simplified landforms, a heroic composition. The route is a strong graphic path through the landscape.",
    palette: ["poster-orange", "forest-green", "cream"],
    typography: titleFace("stacked gothic"),
    colorMode: "canonical",
    palettes: [
      { id: "park", label: "Park", colors: ["poster-orange", "forest-green", "cream"] },
      { id: "desert", label: "Desert", colors: ["terracotta", "turquoise", "sand"] },
      { id: "alpine", label: "Alpine", colors: ["navy", "cream", "scarlet"] },
      { id: "coast", label: "Coast", colors: ["sea-blue", "cream", "coral"] },
    ],
  },
  {
    id: "watercolour",
    label: "Watercolor",
    prompt:
      "Travel journal watercolour: loose wet-on-wet washes, fine ink outlines, handwritten labels, visible paper texture and paint blooms. Soft, personal, not a printed atlas.",
    palette: [],
    typography: titleFace("handwritten ink"),
    colorMode: "open",
    openHint: "Choose washes from the land and water in the frame; do not lock a preset trio.",
  },
  {
    id: "art-deco",
    label: "Art deco",
    prompt:
      "Art deco travel poster: geometric forms, sunburst behind the title, stylized typography, stepped frames, simplified landforms. Elegant 1920s luxury-line advertisement.",
    palette: ["black", "gold", "ivory"],
    typography: titleFace("geometric deco"),
    colorMode: "canonical",
    palettes: [
      { id: "black-gold", label: "Black and gold", colors: ["black", "gold", "ivory"] },
      { id: "luxury-line", label: "Luxury line", colors: ["gold", "teal", "cream"] },
      { id: "ocean-liner", label: "Ocean liner", colors: ["silver", "navy", "cream"] },
    ],
  },
  {
    id: "linen-postcard",
    label: "Linen postcard",
    prompt:
      "1950s American linen postcard: faded canvas weave, stacked vintage display lettering for the explicitly supplied title, a highway-shield cartouche. Print only the supplied text, without adding a greeting, slogan, prefix, or suffix. The route is a bold road-trip line. Mid-century roadside Americana, no parchment and no neon.",
    palette: ["linen-cream", "chrome-teal", "bumper-red"],
    typography: titleFace("stacked vintage display lettering using only the supplied title"),
    colorMode: "canonical",
    palettes: [
      { id: "chrome", label: "Chrome", colors: ["linen-cream", "chrome-teal", "bumper-red"] },
      { id: "civic", label: "Civic", colors: ["linen-cream", "navy", "barn-red"] },
    ],
  },
  {
    id: "art-nouveau",
    label: "Art nouveau",
    prompt:
      "Art nouveau travel poster in the manner of Mucha: organic vine frames, flowing hairline borders, a decorative title cartouche. The route is a single elegant path. Belle-époque luxury, floral and curved, not geometric deco.",
    palette: ["cream", "gold-green", "muted-rose"],
    typography: titleFace("flowing nouveau"),
    colorMode: "canonical",
    palettes: [
      { id: "mucha-spring", label: "Mucha spring", colors: ["cream", "gold-green", "muted-rose"] },
    ],
  },
  {
    id: "bauhaus",
    label: "Bauhaus",
    prompt:
      `Bauhaus constructivist map poster in the manner of the Weimar and Dessau workshops: surrounding land and water as flat color fills preserving their supplied outlines and positions. Heavy rules and bars in the darkest ink structure the sheet. The route is one even graphic stroke of uniform weight tracing the given path. No shading, gradients, texture, ornament, or pictorial landscape. Set the title in a geometric sans built from circles and straight strokes, like Herbert Bayer's universal alphabet: large, single weight, tight tracking, lowercase. ${suppliedStats("in the same face at a smaller size with middle-dot separators")} Flat unmodulated ink only; no serifs, outlines, shadows, or hand lettering.`,
    palette: ["red", "yellow", "blue", "black", "white"],
    typography: titleFace("lowercase geometric universal sans with smaller same-face supplied stats"),
    colorMode: "canonical",
    palettes: printPalettes(bauhausPalettes, bauhausPaletteNames, {
      primary: ["red", "yellow", "blue", "black", "white"],
    }),
  },
  {
    id: "middle-earth",
    label: "Middle-earth",
    prompt:
      "Hand-inked map on aged parchment in the style of a Tolkien journey map. Tree-cluster forests, calligraphic labels, an ornate compass rose, and a decorative cartouche for the title. The route is an unbroken oxblood ink line preserving all supplied segment breaks. Warm tea-stain paper, sepia ink, no modern cartography.",
    palette: ["tea-stain", "sepia", "oxblood"],
    typography: titleFace("calligraphic uncials"),
    colorMode: "identity",
  },
  {
    id: "blueprint",
    label: "Blueprint",
    prompt:
      "Cyanotype architectural blueprint: deep cyan paper, white technical linework, dimension ticks and a stamped title block. The route is a heavier white line. Drafting-room precision, no color besides cyan and white.",
    palette: ["cyan", "white"],
    typography: titleFace("stamped technical sans"),
    colorMode: "identity",
  },
  {
    id: "rpg",
    label: "16-bit RPG",
    prompt:
      "16-bit RPG overworld map: chunky pixel tiles, sprite-like landmarks, solid path for the route preserving all supplied segment breaks, limited NES-era palette, no anti-aliasing. Looks like a pause-screen map from a 1990s SNES game.",
    palette: ["nes-green", "nes-blue", "nes-tan"],
    typography: titleFace("pixel caps"),
    colorMode: "canonical",
    palettes: [
      { id: "overworld", label: "Overworld", colors: ["nes-green", "nes-blue", "nes-tan"] },
      { id: "dungeon", label: "Dungeon", colors: ["slate", "purple", "gold"] },
      { id: "winter", label: "Winter", colors: ["ice", "grey", "navy"] },
      { id: "desert", label: "Desert", colors: ["tan", "orange", "brown"] },
    ],
  },
  {
    id: "custom",
    label: "Custom",
    prompt: "",
    palette: [],
    typography: "",
    colorMode: "identity",
  },
];

/** Shared browsing order for theme pickers and the example gallery. */
export const THEME_GROUPS = [
  { id: "classic", label: "Classic", styleIds: ["wpa", "linen-postcard", "art-deco", "art-nouveau", "risograph"] },
  { id: "procedural", label: "Map prints", styleIds: ["modernist", "bauhaus", "swiss"] },
  { id: "technical", label: "Technical", styleIds: ["vintage-topo", "blueprint"] },
  { id: "whimsical", label: "Whimsical", styleIds: ["watercolour", "middle-earth", "rpg"] },
].map(({ styleIds, ...group }) => ({
  ...group,
  styles: styleIds.map((id) => POSTER_STYLES.find((style) => style.id === id)!),
}));

/** Product default for new poster setups (one-tap generate). */
export const DEFAULT_STYLE_ID = "wpa";

export const DEFAULT_POSTER_STYLE =
  POSTER_STYLES.find((item) => item.id === DEFAULT_STYLE_ID) ?? POSTER_STYLES[0];

export function styleById(id: string): PosterStyle {
  return POSTER_STYLES.find((item) => item.id === id) ?? DEFAULT_POSTER_STYLE;
}

export function styleLabel(id: string, fallback?: string): string {
  if (id === "perspective" && fallback) return perspectiveStyleLabel(fallback);
  const match = POSTER_STYLES.find((item) => item.id === id);
  if (match) return match.label;
  const trimmed = fallback?.trim();
  const retiredLabels: Record<string, string> = {
    minimalist: "Minimalist",
    transit: "Transit diagram",
    flat: "Flat",
    "star-chart": "Star chart",
    psychedelic: "Psychedelic",
    neobrutalism: "Neobrutalism",
  };
  const retiredLabel = retiredLabels[id];
  return trimmed || retiredLabel || id || "Unknown theme";
}

export function isCostumeStyle(style: PosterStyle): boolean {
  return style.colorMode === "canonical" || style.colorMode === "open";
}

export function stylePalettes(style: PosterStyle): StylePalette[] {
  return style.palettes ?? [];
}

export function showsPalettePicker(style: PosterStyle): boolean {
  return isCostumeStyle(style) && paletteChoices(style).length > 1;
}

/** Auto is a choice only when the renderer actually chooses colors. */
export function paletteChoices(style: PosterStyle): StylePalette[] {
  const palettes = stylePalettes(style);
  return style.colorMode === "canonical" && palettes.length
    ? palettes
    : [{ id: AUTO_PALETTE_ID, label: "Auto", colors: [] }, ...palettes];
}

export function defaultPaletteId(style: PosterStyle): string {
  return paletteChoices(style)[0].id;
}

export function normalizePaletteId(style: PosterStyle, paletteId?: string | null): string {
  if (!isCostumeStyle(style) || !stylePalettes(style).length) return AUTO_PALETTE_ID;
  const defaultId = defaultPaletteId(style);
  if (!paletteId || paletteId === AUTO_PALETTE_ID) return defaultId;
  return stylePalettes(style).some((item) => item.id === paletteId) ? paletteId : defaultId;
}

export function paletteIdsForStyle(style: PosterStyle, selected?: string[] | null): string[] {
  if (!isCostumeStyle(style) || !stylePalettes(style).length) return [AUTO_PALETTE_ID];
  const ids = [...new Set((selected ?? []).map((id) => normalizePaletteId(style, id)))];
  return ids.length ? ids : [defaultPaletteId(style)];
}

export function planSlotKey(styleId: string, paletteId: string) {
  return `${styleId}::${paletteId}`;
}

export function parsePlanSlotKey(key: string): { styleId: string; paletteId: string } {
  const split = key.indexOf("::");
  if (split < 0) return { styleId: key, paletteId: AUTO_PALETTE_ID };
  return { styleId: key.slice(0, split), paletteId: key.slice(split + 2) };
}

export function stylePlanSlots(
  styleIds: string[],
  paletteIdsByStyle?: Record<string, string[] | undefined>,
): Array<{ styleId: string; paletteId: string; key: string }> {
  return styleIds.flatMap((styleId) => {
    const style = styleById(styleId);
    return paletteIdsForStyle(style, paletteIdsByStyle?.[styleId]).map((paletteId) => ({
      styleId,
      paletteId,
      key: planSlotKey(styleId, paletteId),
    }));
  });
}

export function paletteChoiceLabel(style: PosterStyle, paletteId: string) {
  const id = normalizePaletteId(style, paletteId);
  return paletteChoices(style).find((item) => item.id === id)?.label ?? id;
}

export function planSlotLabel(styleId: string, paletteId: string, fallback?: string) {
  const theme = styleLabel(styleId, fallback);
  if (!showsPalettePicker(styleById(styleId))) return theme;
  return `${theme} · ${paletteChoiceLabel(styleById(styleId), paletteId)}`;
}

export function specForSlot<T>(
  specs: Partial<Record<string, T>>,
  styleId: string,
  paletteId: string,
): T | undefined {
  const defaultId = defaultPaletteId(styleById(styleId));
  const id = normalizePaletteId(styleById(styleId), paletteId);
  return specs[planSlotKey(styleId, id)] ??
    (id === defaultId ? specs[planSlotKey(styleId, AUTO_PALETTE_ID)] ?? specs[styleId] : undefined);
}

export function snapshotPaletteIds(
  styleIds: string[],
  paletteIdsByStyle?: Record<string, string[] | undefined> | null,
  legacyPaletteId?: string | null,
): Record<string, string[]> {
  const next: Record<string, string[]> = {};
  for (const id of styleIds) {
    const style = styleById(id);
    const fromMap = paletteIdsByStyle?.[id];
    const fallback = !fromMap?.length && styleIds.length === 1 && legacyPaletteId ? [legacyPaletteId] : undefined;
    next[id] = paletteIdsForStyle(style, fromMap ?? fallback);
  }
  return next;
}

export type ResolvedStyleColor = {
  paletteId: string;
  palette: string[];
  prompt: string;
  openPalette: boolean;
};

export function resolveStyleColor(style: PosterStyle, paletteId?: string | null): ResolvedStyleColor {
  const id = normalizePaletteId(style, paletteId);
  if (style.colorMode === "identity") {
    return { paletteId: AUTO_PALETTE_ID, palette: style.palette, prompt: style.prompt, openPalette: false };
  }
  const preset = stylePalettes(style).find((item) => item.id === id);
  if (preset) {
    return { paletteId: id, palette: preset.colors, prompt: style.prompt, openPalette: false };
  }
  if (style.colorMode === "open") {
    const hint = style.openHint?.trim();
    return {
      paletteId: AUTO_PALETTE_ID,
      palette: [],
      prompt: hint ? `${style.prompt} ${hint}` : style.prompt,
      openPalette: true,
    };
  }
  return {
    paletteId: AUTO_PALETTE_ID,
    palette: stylePalettes(style)[0]?.colors ?? style.palette,
    prompt: style.prompt,
    openPalette: false,
  };
}

export const MAX_THEME_SELECTIONS = 8;
export const THEME_SELECTION_LIMIT_MESSAGE = "Choose up to eight theme/palette combinations per batch. Remove a selection before adding another.";

/** Restored setups may exceed the cap: preserve them while allowing removals. */
export function canChangeThemeSelections(currentCount: number, nextCount: number, limit = MAX_THEME_SELECTIONS) {
  return nextCount <= limit || nextCount < currentCount;
}

/** At capacity, a theme with one palette can switch without using another slot. */
export function togglePaletteSelection(current: string[], paletteId: string, totalCount: number, limit = MAX_THEME_SELECTIONS): string[] {
  if (current.includes(paletteId)) return current.filter((id) => id !== paletteId);
  if (current.length === 1 && totalCount === limit) return [paletteId];
  return [...current, paletteId];
}
