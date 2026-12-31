import { TRAIL_COLOR_NAMES } from "./trailColors";

export const DEFAULT_ASPECT_RATIO = "3:4";

/** gpt-image rejects 4:5. 3:4 is the nearest portrait it accepts. */
export function imageAspectRatio(value?: string | null): string {
  const ratio = value?.trim() || DEFAULT_ASPECT_RATIO;
  return ratio === "4:5" ? DEFAULT_ASPECT_RATIO : ratio;
}

export type PosterSpecStyle = {
  name: string;
  medium: string;
  palette: string[];
  typography: string;
  texture: string;
  references: string;
};

export type PosterSpecComposition = {
  aspectRatio: string;
  routePlacement: string;
  titleBlock: string;
  border: string;
  decorations: string[];
};

export type PosterSpecRoute = {
  treatment: string;
  color: string;
  startMarker: string;
  finishMarker: string;
  startName?: string;
  finishName?: string;
  shapeNotes: string;
};

export type PosterSpecGeography = {
  kind: string;
  name: string;
  placement: string;
  treatment: string;
  /** Schematic index color only. Never a poster paint instruction. */
  color?: string;
  /** Schematic region letter only. Never a poster paint instruction. */
  letter?: string;
};

export type PosterSpecLandmark = {
  name: string;
  kind: string;
  placement: string;
  icon: string;
  /** 1-based disc on the schematic; 0 means "use array order". */
  pin: number;
};

export type PosterSpecText = {
  title: string;
  subtitle: string;
  stats: Array<{ label: string; value: string }>;
  rules: string;
};

export type PosterSpecGrounding = {
  images: Array<{ index: number; role: string; legend: string }>;
  rules: string[];
};

export type PosterSpec = {
  promptTemplateVersion?: 1;
  style: PosterSpecStyle;
  composition: PosterSpecComposition;
  route: PosterSpecRoute;
  geography: PosterSpecGeography[];
  landmarks: PosterSpecLandmark[];
  text: PosterSpecText;
  grounding: PosterSpecGrounding;
  negative: string[];
  finalPrompt: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

export function validatePosterSpec(raw: unknown): PosterSpec {
  if (!isRecord(raw)) throw new Error("poster spec must be an object");
  const style = isRecord(raw.style) ? raw.style : {};
  const composition = isRecord(raw.composition) ? raw.composition : {};
  const route = isRecord(raw.route) ? raw.route : {};
  const text = isRecord(raw.text) ? raw.text : {};
  const grounding = isRecord(raw.grounding) ? raw.grounding : {};
  const spec: PosterSpec = {
    ...(raw.promptTemplateVersion === 1 ? { promptTemplateVersion: 1 as const } : {}),
    style: {
      name: asString(style.name),
      medium: asString(style.medium),
      palette: asStringArray(style.palette),
      typography: asString(style.typography),
      texture: asString(style.texture),
      references: asString(style.references),
    },
    composition: {
      aspectRatio: asString(composition.aspectRatio, DEFAULT_ASPECT_RATIO),
      routePlacement: asString(composition.routePlacement),
      titleBlock: asString(composition.titleBlock),
      border: asString(composition.border),
      decorations: asStringArray(composition.decorations),
    },
    route: {
      treatment: asString(route.treatment),
      color: asString(route.color),
      startMarker: asString(route.startMarker),
      finishMarker: asString(route.finishMarker),
      startName: asString(route.startName),
      finishName: asString(route.finishName),
      shapeNotes: asString(route.shapeNotes),
    },
    geography: Array.isArray(raw.geography)
      ? raw.geography.filter(isRecord).map((item) => ({
          kind: asString(item.kind),
          name: asString(item.name),
          placement: asString(item.placement),
          treatment: asString(item.treatment),
          color: asString(item.color) || undefined,
          letter: asString(item.letter) || undefined,
        }))
      : [],
    landmarks: Array.isArray(raw.landmarks)
      ? raw.landmarks.filter(isRecord).map((item, index) => ({
          name: asString(item.name),
          kind: asString(item.kind),
          placement: asString(item.placement),
          icon: asString(item.icon),
          pin: Number(item.pin) > 0 ? Math.round(Number(item.pin)) : index + 1,
        }))
      : [],
    text: {
      title: asString(text.title),
      subtitle: asString(text.subtitle),
      stats: Array.isArray(text.stats)
        ? text.stats.filter(isRecord).map((item) => ({
            label: asString(item.label),
            value: asString(item.value),
          }))
        : [],
      rules: asString(text.rules, "exact spelling, no other text"),
    },
    grounding: {
      images: Array.isArray(grounding.images)
        ? grounding.images.filter(isRecord).map((item) => ({
            index: Number(item.index) || 1,
            role: asString(item.role),
            legend: asString(item.legend),
          }))
        : [],
      rules: asStringArray(grounding.rules),
    },
    negative: asStringArray(raw.negative),
    finalPrompt: asString(raw.finalPrompt),
  };
  if (!spec.text.title.trim()) throw new Error("poster spec is missing a title");
  if (!spec.finalPrompt.trim()) {
    spec.finalPrompt = spec.promptTemplateVersion === 1 ? initialImagePrompt(spec) : fallbackPrompt(spec);
  }
  return spec;
}

/** Things the reference schematic contains that must never be copied into the poster. */
export const PROMPT_EXCLUSIONS = [
  "no legend strip or color key",
  "no number-to-name legend or index",
  "no color-to-name legend or trail color key",
  "no letter-to-name region key",
  "no A/B/C region letters on the finished poster",
  "no schematic category-based fills on named regions",
  "no named region label drawn away from its lettered outline",
  "no schematic route colors on the finished path",
  "no multi-colored GPS track copied from the schematic",
  "no numbered landmark discs, pin numbers, or numbered callouts",
  "no latitude/longitude numbers, coordinates, or grid lines",
  "no scale bar, graphic scale, distance ruler, or map scale",
  "no watermark",
  "no different route than the GPS track on the schematic",
  "no smoothed, straightened, shortcut, or invented path",
  "no omitted out-and-backs, spurs, or crossings",
  "no labels or landmark illustrations covering, breaking, or replacing the route",
  "no landmark icon used as a destination or gap in the path",
];

const NAMED_TEXT_EXCLUSION =
  "no text other than the supplied title, subtitle, and stats in the title block, and the listed landmark, trail, region, and start/finish names on the map";
const ROUTE_ONLY_TEXT_EXCLUSION =
  "no text other than the supplied title, subtitle, and stats in the title block, and optional start/finish names on the map";
const TITLE_BLOCK_EXCLUSION =
  "no title-block text other than the supplied title, subtitle, and stats; no invented date, distance, duration, elevation, season, or sport; no Start or Finish lettering unless those words are in the supplied title, subtitle, or stats";
const ROUTE_ONLY_PLACE_EXCLUSION =
  "no landmark names, trail names, district labels, or invented place names";

export function promptExclusions(routeOnly: boolean) {
  return routeOnly
    ? [...PROMPT_EXCLUSIONS, ROUTE_ONLY_TEXT_EXCLUSION, ROUTE_ONLY_PLACE_EXCLUSION, TITLE_BLOCK_EXCLUSION]
    : [...PROMPT_EXCLUSIONS, NAMED_TEXT_EXCLUSION, TITLE_BLOCK_EXCLUSION];
}

/** Locked at the front of every image prompt. The route is the product. */
export const ROUTE_TRACE_RULE =
  "CRITICAL route fidelity: the GPS track on the schematic is exact. Trace that line exactly — every bend, switchback, out-and-back, spur, and crossing — in the same place relative to water, roads, and landmarks. Do not smooth, straighten, simplify, shortcut, or close gaps. Do not omit any segment. Do not invent any segment. Do not snap the path onto a nearby road unless the schematic already shows that. Colored stretches on the schematic are a private name index only: look up the trail name, then discard the color. Paint the whole path as one styled route of even thickness. Route visibility is non-negotiable: it is the primary visual mark and must maintain strong contrast with its immediate background along every segment. Choose its palette color, weight, and surrounding map detail so the complete route is instantly readable; never let water, terrain, roads, textures, or labels make it fade into the background. Title-block safety is non-negotiable: place the title only in unused negative space, never on, over, through, or beyond the route. Do not crop, hide, fade, cut off, or replace any route segment for title text or its panel; if space is tight, move the title block into unused space or its own band instead of shrinking a supplied title or covering the route. Do not copy the schematic's red or named-trail colors, and do not draw a colored stretch thinner or fainter than the rest. Never interrupt the line for a label, icon, or decoration: the route stays continuous and unoccluded; landmarks annotate it, they do not replace it. A prettier wrong path is a failed poster. North is up.";

export const UNANNOTATED_MAP_TRACE_RULE =
  "CRITICAL route fidelity: the GPS track on the schematic is exact. Trace that line exactly — every bend, switchback, out-and-back, spur, and crossing — in the same place relative to water, roads, and land cover. Do not smooth, straighten, simplify, shortcut, or close gaps. Do not omit any segment. Do not invent any segment. Paint the whole path as one styled route of even thickness. Route visibility is non-negotiable: it is the primary visual mark and must maintain strong contrast with its immediate background along every segment. Choose its palette color, weight, and surrounding map detail so the complete route is instantly readable; never let water, terrain, roads, textures, or labels make it fade into the background. Title-block safety is non-negotiable: place the title only in unused negative space, never on, over, through, or beyond the route. Do not crop, hide, fade, cut off, or replace any route segment for title text or its panel; if space is tight, move the title block into unused space or its own band instead of shrinking a supplied title or covering the route. Never interrupt the line for a label, icon, or decoration. Render the schematic roads and land/water geometry as an unlabeled background map; use satellite imagery when supplied for visible terrain patterns. A prettier wrong path is a failed poster. North is up.";

/**
 * Floor for a title that is still readable when the whole poster image is
 * shown on a phone (about 390px wide), not a zoomed crop. 8% of poster width
 * is about 31px of type at that size.
 */
export const TITLE_CAP_WIDTH_RATIO = 0.08;

export function titleFontSizePx(posterWidthPx: number) {
  return posterWidthPx * TITLE_CAP_WIDTH_RATIO;
}

export const TITLE_PHONE_CLAUSE =
  "Large display title, clearly readable when the whole poster is viewed on a phone, not a zoomed crop, with the title font at least 8% of the poster width.";

export const TITLE_PHONE_RULE =
  "Set the title as a large display title, clearly readable when the whole poster is viewed on a phone, not a zoomed crop, with the title font at least 8% of the poster width. It is the largest text on the sheet. Wrap a long title instead of shrinking it below that size. Stats and map labels stay smaller. Do not add a title when the design has none.";

const TITLE_PHONE_MARK = /clearly readable when the whole poster is viewed on a phone/i;

export function posterHasTitle(title?: string | null) {
  return Boolean(title?.trim());
}

function joinTitleInstruction(base: string, addition: string) {
  const text = base.trim();
  if (!text) return addition;
  if (TITLE_PHONE_MARK.test(text)) return text;
  return `${text}${/[.!?]$/.test(text) ? " " : ". "}${addition}`;
}

/** Drop title-size language so an untitled design is not prompted to grow a title. */
export function stripTitlePhoneLanguage(value: string) {
  return value
    .replace(TITLE_PHONE_RULE, "")
    .replace(TITLE_PHONE_CLAUSE, "")
    .replace(/^[\s.;,]+|[\s.;,]+$/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function withTitlePhoneClause(value: string, hasTitle: boolean) {
  if (!hasTitle) return stripTitlePhoneLanguage(value);
  return joinTitleInstruction(value, TITLE_PHONE_CLAUSE);
}

export function withTitlePhoneRule(value: string, hasTitle: boolean) {
  if (!hasTitle) return stripTitlePhoneLanguage(value);
  if (TITLE_PHONE_MARK.test(value) && /Do not add a title when the design has none/i.test(value)) {
    return value.trim();
  }
  return joinTitleInstruction(stripTitlePhoneLanguage(value), TITLE_PHONE_RULE);
}

export function titlePromptLine(title: string) {
  const text = title.trim();
  if (!text) return "This design has no title. Do not add one.";
  return `Title, exactly: "${text}". ${TITLE_PHONE_RULE}`;
}

const TITLE_STAT = /^title$/i;

function titleBlockClosure(title: string, subtitle: string, stats: string[], people = "", hasLocation = false) {
  const pieces: string[] = [];
  if (title) pieces.push(`the title "${title}"`);
  if (subtitle) pieces.push(`the subtitle "${subtitle}"`);
  if (stats.length) pieces.push(`these stats: ${stats.join(" · ")}`);
  if (hasLocation) pieces.push("the separately supplied location caption, if placed here");
  if (people) pieces.push(`the people credit "${people}"`);
  const allowed = pieces.length ? `only ${pieces.join("; ")}` : "no text";
  return `Title-block text is closed. It may contain ${allowed}. Do not add any other word, number, date, distance, duration, elevation, season, sport, or start/finish label. A style note about stats, metadata, or middle-dot separators applies only to stats listed here and is not permission to invent any. Instruction words in this prompt, including start, finish, marker, out-and-back, date, distance, and duration, are not poster text unless they appear inside that closed list.`;
}

const t = (value?: string) => (value ?? "").trim();

function isPeopleStat(item: { label?: string }) {
  return /^with$/i.test(t(item.label));
}

function isLocationStat(item: { label: string; value: string }) {
  return /^location$/i.test(t(item.label));
}

function locationCredit(stats: Array<{ label: string; value: string }>, overlay = false) {
  const value = t(stats.find(isLocationStat)?.value);
  return value ? `Location caption, exactly: ${JSON.stringify(value)}. Typeset it once as an elegant place caption, such as spaced lettering in a bottom margin or footer, in clear map negative space, or in the title block if that suits the theme. Print only the supplied place text, without a "Location" prefix or invented words. ${overlay ? "Keep it readable." : "Keep it readable and clear of every route segment."} This is display text, not a landmark pin or an instruction to change the geography.` : "";
}

function peopleCreditLine(stats: Array<{ label: string; value: string }>) {
  const item = stats.find((stat) => isPeopleStat(stat) && t(stat.value));
  if (!item) return "";
  return `With ${t(item.value)}`;
}

/** Title-block credit for the people who did the activity. Not a map label. */
function peopleCredit(stats: Array<{ label: string; value: string }>) {
  const line = peopleCreditLine(stats);
  if (!line) return "";
  return `People who did this activity, typeset once in the title block, exactly: "${line}". These are people, not places. Do not add them to the map.`;
}

const DURATION_LABEL = /\b(time|duration)\b/i;

/**
 * A reader can tell what these are from the value alone: 10.0 km, a date,
 * 1h 5m, 14.2 km/h. Two durations need their labels so moving time and
 * elapsed time stay distinct. Elevation and place names stay labeled.
 */
function readsWithoutLabel(
  label: string,
  value: string,
  stats: Array<{ label: string; value: string }>,
): boolean {
  const name = label.toLowerCase();
  if (name === "distance") return /\d(?:\.\d+)?\s*(?:km|mi)\b/i.test(value);
  if (name === "date" || name === "sport" || name === "activity") return true;
  if (/\b(speed|pace)\b/.test(name)) return /\b(?:km\/h|mph|m\/s|min\/km|min\/mi)\b/i.test(value);
  if (DURATION_LABEL.test(label) && /(?:\d\s*h|\d\s*m\b|\d+:\d{2})/i.test(value)) {
    const durations = stats.filter((stat) => DURATION_LABEL.test(stat.label) && t(stat.value));
    return durations.length < 2;
  }
  return false;
}

function typesetStat(
  item: { label: string; value: string },
  stats: Array<{ label: string; value: string }>,
): string {
  const label = t(item.label);
  const value = t(item.value);
  if (!label || readsWithoutLabel(label, value, stats)) return value;
  return `${label} ${value}`;
}

export function isRouteOnlyPoster(spec: PosterSpec) {
  const namedLandmarks = spec.landmarks.some((item) => t(item.name));
  const namedGeography = spec.geography.some((item) => t(item.name));
  return !namedLandmarks && !namedGeography;
}

const sentence = (value: string) => {
  const text = t(value);
  if (!text) return "";
  return /[.!?]$/.test(text) ? text : `${text}.`;
};
const labeled = (label: string, value: string) => {
  const text = t(value);
  if (!text) return "";
  return `${label}: ${/[.!?]$/.test(text) ? text : `${text}.`}`;
};
const list = (values: string[]) => values.map(t).filter(Boolean);
const paragraph = (parts: string[]) => parts.filter(Boolean).join(" ");

/** Planner copy that tells the image model to keep index numbers or hide names. */
const INDEX_AS_ART =
  /numbered[^.]*discs mark landmarks|represented solely by numbered|numbered circular discs matching|printed landmark text labels/i;

function keepAsPosterInstruction(text: string) {
  return !INDEX_AS_ART.test(text);
}

const TRAIL_STRETCH_SCRUB = new RegExp(
  `\\b(${TRAIL_COLOR_NAMES.join("|")})\\s+stretch of the GPS track[,;]?\\s*`,
  "gi",
);

function scrubIndexLanguage(text: string) {
  return text
    .replace(/Numbered[^.!?\n]*discs mark landmarks\.?/gi, "")
    .replace(/Landmarks are represented solely by numbered[^.!?\n]*\.?/gi, "")
    .replace(TRAIL_STRETCH_SCRUB, "")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+\./g, ".")
    .trim();
}

export const TERRAIN_REFERENCE_RULE =
  "The schematic uses one neutral land fill and one water fill to show geometry only; these are not poster colors or terrain categories. Use satellite imagery, when supplied, as the primary reference for visible vegetation, clearings, fields, built areas, and terrain boundaries, translated into the chosen style and palette. Similar-looking terrain should receive similar treatment across park, residential, campus, and district boundaries. Do not give a named or administrative area a distinct fill merely because of its category or schematic outline. Black satellite margins are empty, not terrain.";

export const SINGLE_ROUTE_RULE =
  "All reference images depict the same single GPS route in the same geographic frame. They are complementary views of one route, not separate routes to reproduce. Draw that route exactly once on one unified map. Do not draw one route per reference image, duplicate or offset copies of the track, separate maps, inset maps, or multiple panels. Reference names such as route-only, schematic, and satellite describe the inputs only; do not print those names or reference-image headings on the poster. Preserve the route's actual parallel segments, crossings, out-and-backs, and gaps; those are parts of the one route, not duplicate routes.";

export const MARKER_PLACEMENT_RULE =
  "Place map markers only at the explicitly indicated marker positions on the schematic, and only when requested by this prompt. Preserve their exact locations and count. Do not add, duplicate, move, or infer markers at route bends, crossings, pauses, landmarks, or other points of interest. If the schematic indicates no markers, draw no map markers. Style instructions may change marker appearance, never authorize extra markers or new positions.";

export const EXPLICIT_TEXT_RULE =
  "Printed text is limited to the explicitly supplied title, subtitle, selected stats, people credit, location caption, requested map labels, and text explicitly requested in an edit. Use the supplied wording verbatim; do not invent, paraphrase, prefix, or append words. Do not add greetings, slogans, captions, dates, numbers, or decorative lettering that were not supplied. If no text is supplied, print no text. Style names, atmosphere notes, instructions, and reference-image text are not permission to add printed words. These exact-text constraints override all theme, typography, postcard, and other style conventions.";

/** Apply to every provider request, including old saved prompts and explicit overrides. */
export function withExplicitTextRule(prompt: string): string {
  const text = prompt.trim();
  return text.includes(EXPLICIT_TEXT_RULE) ? text : `${EXPLICIT_TEXT_RULE}\n\n${text}`;
}

/** Also protects saved prompts used for variants and refinements. */
export function withMarkerPlacementRule(prompt: string): string {
  const text = prompt.trim();
  return text.includes(MARKER_PLACEMENT_RULE) ? text : `${MARKER_PLACEMENT_RULE}\n\n${text}`;
}

/** Also protects saved prompts used for variants and refinements. */
export function withSingleRouteRule(prompt: string): string {
  const text = prompt.trim();
  return text.includes(SINGLE_ROUTE_RULE) ? text : `${SINGLE_ROUTE_RULE}\n\n${text}`;
}

export const TITLE_BLOCK_LAYOUT_RULE =
  '“Title block” refers to the grouping of title, subtitle, and stats. It does not necessarily require a box, panel, or separate band; the text may sit naturally within the map’s negative space.';

/**
 * Render a spec as plain prose for the image model. Blank fields and empty
 * arrays are omitted entirely so the model never sees `"palette": []`.
 */
export function specToImagePrompt(spec: PosterSpec): string {
  if (spec.promptTemplateVersion === 1) return withExplicitTextRule(spec.finalPrompt.trim() || initialImagePrompt(spec));
  if (isRouteOnlyPoster(spec)) return unannotatedImagePrompt(spec);
  const sections: string[] = [];
  const routeOnly = isRouteOnlyPoster(spec);

  const lead = scrubIndexLanguage(t(spec.finalPrompt) || fallbackPrompt(spec));
  sections.push(sentence(lead));
  sections.push(SINGLE_ROUTE_RULE);
  sections.push(MARKER_PLACEMENT_RULE);
  sections.push(EXPLICIT_TEXT_RULE);
  sections.push(routeOnly ? UNANNOTATED_MAP_TRACE_RULE : ROUTE_TRACE_RULE);
  if (routeOnly) {
    sections.push(
      "Use the schematic's roads and land/water geometry, with terrain patterns from satellite imagery when supplied, as an unlabeled background map. Do not add place names, landmark icons, trail labels, or district labels.",
    );
  }

  const palette = list(spec.style.palette);
  sections.push(
    paragraph([
      labeled("Style", spec.style.name),
      labeled("Medium", spec.style.medium),
      palette.length ? `Palette: ${palette.join(", ")}.` : "",
      labeled("Typography", withTitlePhoneClause(spec.style.typography, posterHasTitle(spec.text.title))),
      labeled("Texture", spec.style.texture),
      labeled("References", spec.style.references),
    ]),
  );

  const decorations = list(spec.composition.decorations);
  sections.push(
    paragraph([
      labeled("Aspect ratio", spec.composition.aspectRatio),
      labeled("Route placement", spec.composition.routePlacement),
      labeled("Title block", withTitlePhoneClause(spec.composition.titleBlock, posterHasTitle(spec.text.title))),
      TITLE_BLOCK_LAYOUT_RULE,
      labeled("Border", spec.composition.border),
      decorations.length ? `Decorations: ${decorations.join(", ")}.` : "",
      "Do not draw a scale bar, graphic scale, or distance ruler — they will not be accurate. Do not invent a distance. A distance appears in the title block only when it is one of the supplied stats.",
    ]),
  );

  sections.push(
    paragraph([
      routeLine(spec.route.treatment, spec.route.color),
      markerPrompt(spec.route.startMarker, spec.route.finishMarker, spec.route.startName, spec.route.finishName),
      labeled("Route shape", spec.route.shapeNotes),
    ]),
  );

  const geography = spec.geography
    .map((item) => {
      const head = [t(item.kind), t(item.name)].filter(Boolean).join(" ");
      const treatment = isColoredTrail(item)
        ? posterTrailTreatment()
        : isNamedRegion(item)
          ? posterRegionTreatment()
          : t(item.treatment);
      const tail = [t(item.placement), treatment].filter(Boolean).join("; ");
      if (!head && !tail) return "";
      return tail ? `${head || "feature"} (${tail})` : head;
    })
    .filter(Boolean);
  if (geography.length) {
    const regionNote = spec.geography.some(isNamedRegion)
      ? " CRITICAL region fidelity: each lettered outline on the schematic is the exact footprint of that named district. Draw and write the name across that same area — same place, same extent. Do not drift, slide, shrink, or invent a different region. The outline and letter are a private location index only. Discard them after positioning the name. Do not assign a distinct fill based on district or land-use category; use visible terrain and the poster palette. Do not draw the letters, a pin, a building icon, or a key."
      : "";
    const trailKey = trailColorKey(spec.geography);
    const regionKey = regionLetterKey(spec.geography);
    sections.push(`Geography: ${geography.join("; ")}.${regionNote}${trailKey}${regionKey}`);
  }

  const landmarks = spec.landmarks
    .filter((item) => t(item.name))
    .map((item, index) => formatLandmarkKeyEntry(item, index));
  if (landmarks.length) {
    sections.push(
      `Landmarks: the numbered discs on the schematic are a private location index. Look up where each place sits, then discard the number. A small marker may sit on the route at that spot. Write each name once, in the poster lettering, beside the marker — offset off the path so the label occludes the route as little as possible. Any icon or illustration sits with the name, off the path, and must stay small. Never cover, break, gap, or replace the route with a label or icon, and never treat an icon as a destination. Do not draw the numbers. Do not add a legend, key, or numbered callouts. ${landmarks.join("; ")}.`,
    );
  }

  const titled = posterHasTitle(spec.text.title);
  const peopleLine = peopleCreditLine(spec.text.stats);
  const people = peopleCredit(spec.text.stats);
  const title = t(spec.text.title);
  const subtitle = t(spec.text.subtitle);
  const statItems = spec.text.stats.filter(
    (item) => t(item.value) && !TITLE_STAT.test(t(item.label)) && !isPeopleStat(item) && !isLocationStat(item),
  );
  const stats = statItems.map((item) => typesetStat(item, statItems));
  const droppedLabel = statItems.some((item, index) => stats[index] === t(item.value) && t(item.label));
  const hasDistance = statItems.some(
    (item) => /\bdistance\b/i.test(item.label) || /\d(?:\.\d+)?\s*(?:km|mi)\b/i.test(item.value),
  );
  sections.push(
    paragraph([
      titlePromptLine(title),
      subtitle ? `Subtitle, exactly: "${subtitle}".` : "",
      stats.length ? `Stats to typeset, exactly: ${stats.join(" · ")}.` : "No stats were supplied. Do not set a stats line.",
      stats.length
        ? `Typeset each item once, exactly as written${droppedLabel ? ", with no category word added in front. A distance, date, duration, or speed already says what it is" : ""}.`
        : "",
      people,
      locationCredit(spec.text.stats),
      hasDistance
        ? "Do not repeat a value in the title block: the distance must not appear as both a large display figure and a labeled line."
        : "",
      titleBlockClosure(title, subtitle, stats, peopleLine, Boolean(locationCredit(spec.text.stats))),
      labeled("Text rules", withTitlePhoneRule(spec.text.rules, titled)),
    ]),
  );

  const images = spec.grounding.images
    .filter((item) => t(item.role) || t(item.legend))
    .map((item) => `image ${item.index} is the ${t(item.role) || "reference"}${t(item.legend) ? ` (${t(item.legend)})` : ""}`);
  const hasRouteOnly = spec.grounding.images.some((item) => /route-only|silhouette/i.test(item.role));
  const hasSatellite = spec.grounding.images.some((item) => /satellite/i.test(item.role));
  const groundingRules = list(spec.grounding.rules).filter(keepAsPosterInstruction);
  sections.push(
    paragraph([
      images.length ? `Reference images: ${images.join("; ")}.` : "",
      TERRAIN_REFERENCE_RULE,
      routeOnly
        ? "The schematic is the geographic source of truth. Copy the route shape as a traced original, not an interpretation: same shape, same turns, same position against water, roads, and land cover; north is up. Paint that path as one styled line. Do not copy the schematic's red."
        : "The schematic is the geographic source of truth. Copy the route shape as a traced original, not an interpretation: same shape, same turns, same position against water, roads, and landmarks; north is up. Paint that path as one styled line. Do not copy the schematic's route colors.",
      hasRouteOnly
        ? "The route-only image is the same red GPS track as the schematic, with geography removed. Every separate red stroke on it is a required segment — including lines that run parallel, hug a shore, or almost touch. Do not drop a stroke because water or another part of the route is nearby."
        : "",
      hasSatellite
        ? "The satellite image is real aerial photography of the same frame, with the same red GPS track overlaid. Use it to read land cover, water, vegetation, and built areas, and to confirm every bend, parallel, and shore hug. Every separate red stroke on it is a required segment — including lines that run parallel, hug a shore, or almost touch. Do not drop a stroke because water or another part of the route is nearby. Do not copy the photograph or its colors; keep the poster stylized. The red line is the same exact track as the schematic. If the photograph is surrounded by black, that black is empty margin, not land, water, or sky."
        : "",
      landmarks.length
        ? "The schematic's numbered discs are scaffolding, not artwork. Copy geography and the exact route from the reference; replace every disc with a small on-route marker plus the written name from the landmark list, kept off the path so the route stays visible and continuous."
        : "",
      spec.geography.some(isNamedRegion)
        ? "The schematic's lettered outlines are scaffolding, not artwork. Position each district name within that same footprint, using the geography list. Discard the outline and letter; do not give the district a separate category-based fill."
        : "",
      groundingRules.length ? `${groundingRules.map(sentence).join(" ")}` : "",
    ]),
  );

  const avoid = Array.from(
    new Set([
      ...list(spec.negative).filter(keepAsPosterInstruction),
      ...promptExclusions(routeOnly).map(rule => locationCredit(spec.text.stats)
        ? rule.replace("the supplied title, subtitle, and stats", "the supplied title, subtitle, stats, and separately supplied location caption")
        : rule),
      ...(posterHasTitle(spec.text.title)
        ? [
            "no caption-sized title",
            "no title too small to read when the whole poster is viewed on a phone",
          ]
        : ["no invented title"]),
    ]),
  );
  sections.push(`Avoid: ${avoid.join("; ")}.`);

  return sections.filter(Boolean).join("\n\n");
}

export function landmarkPin(item: { pin?: number; name?: string }, index: number) {
  return item.pin && item.pin > 0 ? item.pin : index + 1;
}

const NAMED_REGION_KINDS = new Set([
  "neighbourhood",
  "neighborhood",
  "quarter",
  "university",
  "college",
  "campus",
  "park",
  "nature_reserve",
]);

function isNamedRegion(item: PosterSpecGeography) {
  const kind = t(item.kind).toLowerCase();
  if (NAMED_REGION_KINDS.has(kind)) return true;
  return /pale wash|across the (region|district)|not a pin/i.test(item.treatment);
}

function trailColorKey(items: PosterSpecGeography[]) {
  const trails = items.filter(isColoredTrail);
  if (!trails.length) return "";
  const map = trails
    .map((item) => {
      const color = trailColorWord(item);
      return color && t(item.name) ? `${color} = ${t(item.name)}` : "";
    })
    .filter(Boolean);
  if (!map.length) return "";
  return ` Colored stretches of the GPS track are a private trail index, like the numbered discs. Red is unnamed track. Named and unnamed stretches are the same line weight. Look up each color, write that trail name along that stretch, then discard the color. Paint the entire GPS track as one continuous line in the poster route color, same thickness throughout. Never keep the schematic's red or any other index color. Do not draw a color key. ${map.join("; ")}.`;
}

function posterTrailTreatment() {
  return "write the name along that stretch; paint with the poster route color, not the schematic color";
}

function posterRegionTreatment() {
  return "write the name across that same lettered outline; use visible terrain, not category-based fills; do not draw the letter";
}

function regionLetterKey(items: PosterSpecGeography[]) {
  const regions = items.filter(isNamedRegion);
  if (!regions.length) return "";
  const map = regions
    .map((item) => {
      const letter = t(item.letter);
      return letter && t(item.name) ? `${letter} = ${t(item.name)}` : "";
    })
    .filter(Boolean);
  if (!map.length) return "";
  return ` Letters within dashed outlines are a private region index, like the numbered discs. The outline is the exact area to label — do not move it. Look up each letter, write that name across that same area, then discard the letter and outline. Do not draw the letters or a key. Do not assign category-based fills; use visible terrain and the poster palette. ${map.join("; ")}.`;
}

function isColoredTrail(item: PosterSpecGeography) {
  if (/^trail$/i.test(t(item.kind))) return true;
  return Boolean(t(item.color ?? "")) || /stretch of the GPS track/i.test(item.treatment);
}

function trailColorWord(item: PosterSpecGeography) {
  const explicit = t(item.color ?? "").toLowerCase();
  if (explicit) return explicit;
  const match = /^([a-z]+)\s+stretch of the GPS track/i.exec(t(item.treatment));
  return match?.[1]?.toLowerCase() ?? "";
}

function formatLandmarkKeyEntry(
  item: { name: string; kind?: string; placement?: string; icon?: string; pin?: number },
  index: number,
) {
  const pin = landmarkPin(item, index);
  const notes = [t(item.placement ?? ""), t(item.icon ?? "") ? `icon: ${t(item.icon ?? "")}` : ""]
    .filter(Boolean)
    .join("; ");
  return notes ? `${pin} "${t(item.name)}" (${notes})` : `${pin} "${t(item.name)}"`;
}

function routeLine(treatment: string, color: string) {
  const a = t(treatment);
  const b = t(color);
  if (a && b) return `Route: ${a}, in ${b}.`;
  if (a) return `Route: ${a}.`;
  if (b) return `Route color: ${b}.`;
  return "";
}

function placeNamePrompt(startName?: string, finishName?: string) {
  const start = (startName ?? "").trim();
  const finish = (finishName ?? "").trim();
  if (!start && !finish) return "";
  if (start && (!finish || start.toLowerCase() === finish.toLowerCase())) {
    return `Write "${start}" at the start/finish marker. That marker is a private location index; the schematic has no start/finish text. Do not put this name in the title block.`;
  }
  if (start && finish) {
    return `Write "${start}" at the start marker and "${finish}" at the finish marker. Those markers are a private location index; the schematic has no start/finish text. These names sit on the map, not in the title block.`;
  }
  return `Write "${finish}" at the finish marker. That marker is a private location index; the schematic has no start/finish text. Do not put this name in the title block.`;
}

function markerPrompt(start: string, finish: string, startName?: string, finishName?: string) {
  const startMark = start.trim();
  const finishMark = finish.trim();
  const blank = (value: string) => !value || /^none$/i.test(value);
  const marks =
    blank(startMark) && blank(finishMark)
      ? ""
      : startMark && finishMark && startMark.toLowerCase() === finishMark.toLowerCase()
        ? `Marker: ${startMark}.`
        : [startMark && `Start marker: ${startMark}.`, finishMark && `Finish marker: ${finishMark}.`]
            .filter(Boolean)
            .join(" ");
  const named = Boolean((startName ?? "").trim() || (finishName ?? "").trim());
  const symbolRule = marks
    ? named
      ? "Do not letter the words Start or Finish unless they are part of a name this prompt tells you to write. Those names stay on the map, not in the title block."
      : "The marker is a symbol only. Do not letter Start, Finish, or any other word at the marker or in the title block."
    : "";
  return [marks, placeNamePrompt(startName, finishName), symbolRule].filter(Boolean).join(" ");
}

function fallbackPrompt(spec: PosterSpec): string {
  const landmarks = spec.landmarks
    .filter((item) => t(item.name))
    .map((item, index) => formatLandmarkKeyEntry(item, index))
    .join("; ");
  const palette = list(spec.style.palette);
  return [
    `Create a ${t(spec.style.name) || "stylized"} map poster.`,
    sentence(spec.style.medium),
    palette.length ? `Palette: ${palette.join(", ")}.` : "",
    routeLine(spec.route.treatment, spec.route.color),
    markerPrompt(spec.route.startMarker, spec.route.finishMarker, spec.route.startName, spec.route.finishName),
    landmarks
      ? `Landmarks: ${landmarks}. A small marker may sit on the route at each index location; write each name and any icon beside the path so they occlude it as little as possible. Do not draw the numbers or a legend.`
      : isRouteOnlyPoster(spec)
        ? "Render the schematic's roads and land/water geometry, with terrain patterns from satellite imagery when supplied, as an unlabeled background map."
        : "",
    posterHasTitle(spec.text.title)
      ? `Title exactly "${t(spec.text.title)}". ${TITLE_PHONE_RULE}`
      : "This design has no title. Do not add one.",
    t(spec.text.subtitle) ? `Subtitle exactly "${t(spec.text.subtitle)}".` : "",
    "North is up. Trace the schematic route exactly. Do not invent, omit, or simplify any part of the path.",
  ]
    .filter(Boolean)
    .join(" ");
}

/** One owner for each instruction; planner prose cannot override geometry or printed text. */
export function initialImagePrompt(spec: PosterSpec): string {
  return unannotatedImagePrompt(spec, true);
}

/** Same initial poster template, with GPS ink composited after generation. */
export function overlayImagePrompt(spec: PosterSpec, titleArea: string): string {
  return unannotatedImagePrompt(spec, true, titleArea);
}

function unannotatedImagePrompt(spec: PosterSpec, template = false, titleArea?: string): string {
  const overlay = titleArea !== undefined;
  const statItems = spec.text.stats.filter(item => t(item.value) && !TITLE_STAT.test(t(item.label)) && !isPeopleStat(item) && !isLocationStat(item));
  const subtitleParts = t(spec.text.subtitle).split(/\s*·\s*/).filter(Boolean);
  const printed = [...new Set([t(spec.text.title), ...subtitleParts, ...statItems.map(item => typesetStat(item, statItems))].filter(Boolean))];
  const references = spec.grounding.images.map(image =>
    `Image ${image.index}: ${image.role}${image.legend ? ` (${image.legend})` : ""}.`
  );
  const hasSatellite = spec.grounding.images.some(image => /satellite/i.test(image.role));
  const routeReference = spec.grounding.images.find(image => /route-only|silhouette/i.test(image.role));
  const people = peopleCredit(spec.text.stats);
  const location = locationCredit(spec.text.stats, overlay);
  const endpointNames = spec.route.startName || spec.route.finishName
    ? "Only the supplied endpoint names may additionally appear at their map markers."
    : "";
  const text = printed.length
    ? `Print each of these text items once: ${printed.map(value => JSON.stringify(value)).join("; ")}. ${endpointNames || (people || location ? "" : "Add no other text.")}`.trim()
    : people || location
      ? `Print no other title-block text. ${endpointNames}`.trim()
      : "Print no title-block text.";
  const geography = spec.geography.map(item => `${item.kind}: ${item.treatment}`).filter(Boolean);
  return [
    `Create a north-up ${spec.style.name} map poster. Aspect ratio: ${spec.composition.aspectRatio}.`,
    overlay
      ? "Create one finished poster including the requested lettering. No GPS route, highlighted trail, start or finish symbols, or map markers. These will be added separately. Keep all geography at the exact normalized pixel coordinates of the schematic, edge to edge. Do not shift, rotate, rescale or crop the map to accommodate typography or a border."
      : SINGLE_ROUTE_RULE,
    overlay ? "" : MARKER_PLACEMENT_RULE,
    EXPLICIT_TEXT_RULE,
    template ? "Geometry and exact-text constraints take priority over any conflicting style conventions. Apply the style without simplifying, omitting, moving, or inventing geographic features. Do not copy reference scaffolding colors or symbols as design choices." : "",
    references.join(" "),
    TERRAIN_REFERENCE_RULE,
    ...(overlay ? [
      hasSatellite ? "The satellite shows the same frame and defines visible terrain patterns. Black margins, if present, are empty. Keep the output stylized." : "",
      "Use subdued linework for roads and shorelines so the later overlay will be legible. Title place names are display text only.",
    ] : [
      `${routeReference ? `Image ${routeReference.index} defines the exact route geometry and endpoints; the schematic locates them within the geography.` : "The schematic defines the exact GPS route, endpoint positions and geographic layout."} Preserve every segment, bend, crossing, out-and-back and gap, in the same position relative to the geography. Do not smooth, straighten, shortcut, add connections, or snap onto nearby roads. Background roads, bridges and shorelines must never become route segments. Title place names are display text only; use the supplied geometry throughout generation and refinement.`,
      hasSatellite ? "The satellite shows the same frame and defines visible terrain patterns. Its red overlay depicts the same GPS path. Black margins, if present, are empty. Keep the output stylized." : "",
      template
        ? "The route is the primary graphic mark and must be immediately obvious when the complete poster is viewed on a phone. Choose one palette ink for maximum route contrast first, then choose all surrounding fills and linework to support it. Draw the route as one bold stroke of uniform weight, visibly thicker and higher-contrast than every background road, highway, shoreline, water hatch, and decorative outline. Use pale, subdued inks or tints for background linework; never let it compete with the route. Do not use a faint or low-contrast route to make room for a dark background map. Preserve segment breaks and close parallel segments. Keep the complete route clear of labels, decoration and texture."
        : `Draw the route in ${spec.route.color}, with uniform weight and strong contrast against every adjacent surface. Keep background linework thinner and subdued; it must not share the route's combination of color and weight. Preserve segment breaks. Keep the complete route clear of labels, decoration and texture.`,
      markerPrompt(spec.route.startMarker, spec.route.finishMarker, spec.route.startName, spec.route.finishName),
      /^none$/i.test(spec.route.startMarker) && /^none$/i.test(spec.route.finishMarker) ? "Draw no endpoint markers." : "Keep each endpoint marker at its supplied reference position.",
    ]),
    paragraph([
      labeled("Medium", spec.style.medium),
      template
        ? spec.style.palette.length
          ? `Use only these palette inks: ${spec.style.palette.join(", ")}. Tints and the paper showing through are allowed; do not introduce additional ink colors. Choose their allocation across the ${overlay ? "lettering and background" : "route, markers, lettering, and background"} for clear contrast. Forest and water must also use this palette; reference-image greens and blues are not additional allowed inks.`
          : overlay ? "Choose a coherent palette suited to the style and reference imagery." : "Choose a coherent palette suited to the style and reference imagery, with a clearly distinguished route color."
        : labeled("Palette", spec.style.palette.join(", ")),
      labeled("Typography", stripTitlePhoneLanguage(spec.style.typography)),
      template && spec.style.texture ? `Atmosphere note (visual appearance only; never print it): ${JSON.stringify(spec.style.texture)}.` : labeled("Texture", spec.style.texture),
      labeled(template ? "Style instructions" : "Style inspiration", spec.style.references),
      labeled("Title placement", stripTitlePhoneLanguage(spec.composition.titleBlock)),
      TITLE_BLOCK_LAYOUT_RULE,
      labeled("Border", spec.composition.border),
      labeled("Decorations", spec.composition.decorations.join(", ")),
    ]),
    template
      ? `Style only the supplied background geography${spec.geography.length ? ` (${spec.geography.map(item => item.kind).join(", ")})` : ""}. Choose its colors and surface treatments from the style and palette. Preserve every supplied shape and position; do not invent or omit geography. Confine print misregistration to background texture.`
      : geography.length ? `Background treatments: ${geography.join("; ")}. Preserve geographic shapes and positions; apply the theme through color and surface treatment. Confine print misregistration to background texture.` : "",
    text,
    people,
    location,
    posterHasTitle(spec.text.title)
      ? "Make the title the largest text, with font size at least 8% of poster width. Wrap as needed." +
        (overlay ? "" : " Place it in unused space or a separate band without covering or cropping the route.")
      : "There is no title.",
    overlay && (printed.length || people || location) ? `Group the supplied text in the ${titleArea} of the existing map frame, leaving the rest clear. Keep the geography fixed beneath the lettering.` : "",
    `${location ? "No place annotations beyond the supplied location caption." : "No additional place annotations."} No legend, scale bar, coordinate grid or watermark.`,
  ].filter(Boolean).join("\n\n");
}
