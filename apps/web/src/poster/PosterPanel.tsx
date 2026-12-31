import { AISelectionCount, ComposerLoading, generateImageLabel, PosterSection, ThemeChoiceCard } from "./ComposerControls";
import { BackgroundPreview } from "./BackgroundPreview";
import { ThemeSections } from "./ThemeSections";
import { PaletteChips } from "./PaletteChips";
import { generationPlan, isTheme, type ProceduralExtent, type Theme } from "./procedural/themes";
import { noteArrivedPosters } from "../gallery/arrivedPosters";
import type { GeographyScene } from "../../../api/src/osm/geographyPolicy";
import { GEOGRAPHY_BUCKETS, GEOGRAPHY_VERSION, automaticGeographyAllowance, loadedGeographyIds, visibleGeographyIds } from "../../../api/src/osm/geographyPolicy";
import { beginGeneration } from "../gallery/generationState";
import { ThemeExamples } from "./ThemeExamples";
import { locationCaption, locationInput } from "./location";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import {
  fetchPosterCapabilities,
  fetchPosterQuota,
  fetchPosterContext,
  fetchPosterRoute,
  fetchPosterLocation,
  fetchPosterGeography,
  formatKm,
  lookupPosterLandmark,
  submitPosterBatch,
  generateProceduralPosters,
  ExpiredMapSceneError,
  uploadPosterReferences,
  type FormattedStat,
  type ImageModelOption,
  type NamedArea,
  type NamedWay,
  type PosterContext,
  type PosterPoi,
  type PosterRecord,
  type PosterSpec,
  type PosterWays,
} from "../api";
import { defaultCorridorM, formatCorridorM } from "../../../api/src/osm/corridor";
import {
  clipWaysSoftThenHard,
  convexHullRing,
  endRadiusM,
  loopBandRing,
  outerExpandM,
  rectangleRing,
  rectangleTooSmall,
  rotatedBoxRing,
  shapePadM,
  type LngLat,
} from "../../../api/src/osm/geoExtent";
import {
  appendOutlinePoint,
  commitOutline,
  emptyOutline,
  liveOutline,
  pointsChanged,
  redoOutline,
  removeOutlinePoint,
  undoOutline,
  type GeoEdit,
  type OutlineHistory,
} from "./polygonEdit";

type GeoScope = "all" | "corridor" | "ends" | "box" | "hull" | "loop" | "rectangle" | "polygon";

const GEO_SCOPES: { id: GeoScope; label: string; hint: string }[] = [
  { id: "all", label: "All", hint: "Full map area." },
  { id: "corridor", label: "Corridor", hint: "A band around the route." },
  { id: "ends", label: "Wider ends", hint: "A narrow band with more space at the start and finish." },
  { id: "box", label: "Rotated box", hint: "A rectangle aligned with the route." },
  { id: "hull", label: "Convex hull", hint: "A padded outline around the route." },
  { id: "loop", label: "Inside loop", hint: "Inside a closed route, with a small outer margin." },
  { id: "rectangle", label: "Rectangle", hint: "Click two corners on the map. Drag a corner to resize." },
  { id: "polygon", label: "Polygon", hint: "Click to add corners, drag to move, right-click to remove." },
];

import { clampCrop, isClosedLoop, isNearCroppedRoute, paddedBbox, schematicBbox, shiftRouteSpans, sliceTrack, sliceTrackBreaks, snapIndex, snapRadius, trackDistanceM } from "./crop";
import {
  FEATURE_CATALOG,
  DEFAULT_FEATURE_IDS,
  MAX_NEAR_ROUTE_M,
  clampNearRouteM,
  defaultLandmarkNearM,
  contextFeatureQuery,
  nearRouteMForKind,
  type FeatureOption,
} from "./featureCatalog";
import { renderContactSheets, type GroundingLayer } from "./grounding/contactSheet";
import { createReferenceUploadCache } from "./referenceUploadCache";
import { selectReferenceLayers } from "./grounding/referenceLayers";
import {
  DEFAULT_ASPECT_RATIO,
  renderSchematicDataUrl,
  schematicLayersFromFeatureIds,
} from "./grounding/renderSchematic";
import { maskIsActive, type GeoMask } from "./grounding/geoMask";
import { satelliteReferenceMask } from "./grounding/satelliteMask";
import { renderMaskedSatellite, snapshotTiles, type SatelliteFrame } from "./grounding/snapshotTiles";
import {
  applyTrailAlias,
  nextTrailAliases,
  relocateLandmark,
  renamedLandmark,
  resizedNamedWay,
  trailSourceName,
  userLandmark,
  userNamedWay,
} from "./annotate";
import {
  captureEditorSnapshot,
  editorSeed,
  restoreEditor,
  styleIdFromRecord,
} from "./editorSnapshot";
import { formatPeople, parsePeople, PEOPLE_INPUT_MAX } from "./people";
import { applyStatUnits, DEFAULT_STAT_IDS, distanceToMeters, formatDistance, type StatUnits } from "./statUnits";
import { addedFeatureIds, forgetDismissedForLayers, takeFreshNames } from "./autoNames";
import { MAX_LABELS, prioritizeLabels } from "./labels";
import { cropCoordinates, nearestPlaceName } from "./places";
import { assignAreaLetters } from "./areaLetters";
import { assignTrailColors } from "./trailColors";
import {
  minMaxReferences,
  uiImageModelFromCapabilities,
  variantCount,
} from "./imageModels";

import {
  AUTO_PALETTE_ID,
  DEFAULT_POSTER_STYLE,
  THEME_GROUPS,
  MAX_THEME_SELECTIONS,
  canChangeThemeSelections,
  defaultPaletteId,
  normalizePaletteId,
  paletteChoices,
  paletteIdsForStyle,
  parsePlanSlotKey,
  planSlotKey,
  resolveStyleColor,
  showsPalettePicker,
  styleById,
  togglePaletteSelection,
} from "./styles";




const DEFAULT_VARIANTS = 1;
const EMPTY_POIS: PosterPoi[] = [];
const EMPTY_WAYS: NamedWay[] = [];
const EMPTY_AREAS: NamedArea[] = [];

const SCHEMATIC_LEGEND =
  "red = unnamed GPS track; colored route stretches = named trails, private color index, do not copy onto the poster; grey = roads; neutral land fill and blue water fill show land/water geometry only, not terrain categories or poster colors; blue shoreline = coastline; brown lines = cliffs; dashed outline + letter = named district, private region index, use for label placement without a distinct area fill; numbered discs = private location index, do not copy; use satellite imagery for terrain patterns";

const GEOGRAPHY_LEGEND = "red = GPS track; grey = roads; neutral land fill and blue water fill show land/water geometry only, not terrain categories or poster colors; blue shoreline = coastline; brown lines = cliffs; use satellite imagery for terrain patterns";

const ROUTE_ONLY_LEGEND = "red = GPS track";

const SATELLITE_LEGEND =
  "real aerial imagery of the same frame; red = GPS track; use for land cover, water, vegetation, and built form; every red stroke is a required segment; do not copy the photograph";

const SATELLITE_MASK_LEGEND = `${SATELLITE_LEGEND}; black margin is empty, not land, water, or sky`;

/** Wait until the crop sliders settle before opening another WebGL map. */
const SATELLITE_SNAPSHOT_DELAY_MS = 300;


function chipHighlight(
  kind: "area" | "trail" | "poi",
  name: string,
  onHighlightChange?: (highlight: { kind: "area" | "trail" | "poi"; name: string } | null) => void,
) {
  return {
    onMouseEnter: () => onHighlightChange?.({ kind, name }),
    onMouseLeave: () => onHighlightChange?.(null),
    onFocus: () => onHighlightChange?.({ kind, name }),
    onBlur: () => onHighlightChange?.(null),
  };
}

function LandmarkChip({
  kind,
  name,
  label,
  title,
  selected,
  touchUi,
  editing = false,
  draft = name,
  onSelect,
  onEdit,
  onDraft,
  onSave,
  onCancel,
  onRemove,
  onHighlightChange,
}: {
  kind: "area" | "poi";
  name: string;
  label: string;
  title: string;
  selected: boolean;
  touchUi: boolean;
  editing?: boolean;
  draft?: string;
  onSelect: () => void;
  onEdit?: () => void;
  onDraft?: (value: string) => void;
  onSave?: (value: string) => void;
  onCancel?: () => void;
  onRemove: () => void;
  onHighlightChange?: (highlight: { kind: "area" | "trail" | "poi"; name: string } | null) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const skipBlurRef = useRef(false);
  useEffect(() => {
    if (!editing) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [editing]);
  if (onEdit) {
    return (
      <span
        className={`chip on${selected ? " is-selected" : ""}`}
        title={editing ? undefined : `${title}. Click the name to rename.`}
        {...chipHighlight(kind, name, onHighlightChange)}
      >
        {editing ? (
          <input
            ref={inputRef}
            className="chip-edit"
            value={draft}
            aria-label={`Rename ${name}`}
            onChange={(event) => onDraft?.(event.target.value)}
            onBlur={() => {
              if (skipBlurRef.current) {
                skipBlurRef.current = false;
                return;
              }
              onSave?.(inputRef.current?.value ?? draft);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                onSave?.(event.currentTarget.value);
              }
              if (event.key === "Escape") {
                event.preventDefault();
                skipBlurRef.current = true;
                onCancel?.();
              }
            }}
          />
        ) : (
          <button type="button" className="chip-name" onClick={onEdit}>
            {label}
          </button>
        )}
        <button
          type="button"
          className="chip-remove"
          aria-label={`Remove ${name}`}
          title={`Remove ${name}`}
          onMouseDown={(event) => event.preventDefault()}
          onClick={onRemove}
        >
          ×
        </button>
      </span>
    );
  }
  if (!touchUi) {
    return (
      <button
        type="button"
        className="chip on"
        title={title}
        onClick={onRemove}
        {...chipHighlight(kind, name, onHighlightChange)}
      >
        {label} ×
      </button>
    );
  }
  return (
    <span
      className={`chip on${selected ? " is-selected" : ""}`}
      title={title}
      {...chipHighlight(kind, name, onHighlightChange)}
    >
      <button type="button" className="chip-name" onClick={onSelect}>
        {label}
      </button>
      <button
        type="button"
        className="chip-remove"
        aria-label={`Remove ${name}`}
        title={`Remove ${name}`}
        onClick={onRemove}
      >
        ×
      </button>
    </span>
  );
}

function TrailChip({
  trail,
  editing,
  draft,
  selected,
  touchUi,
  onSelect,
  onEdit,
  onDraft,
  onSave,
  onCancel,
  onEditExtent,
  onRemove,
  onHighlightChange,
}: {
  trail: NamedWay;
  editing: boolean;
  draft: string;
  selected?: boolean;
  touchUi?: boolean;
  onSelect?: () => void;
  onEdit: () => void;
  onDraft: (value: string) => void;
  onSave: (value: string) => void;
  onCancel: () => void;
  onEditExtent: () => void;
  onRemove: () => void;
  onHighlightChange?: (highlight: { kind: "area" | "trail" | "poi"; name: string } | null) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const skipBlurRef = useRef(false);
  useEffect(() => {
    if (!editing) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [editing]);
  const title =
    trail.source === "user" ? "Named by hand on the schematic" : "Named trail on the schematic";
  return (
    <span
      className={`chip on${selected ? " is-selected" : ""}`}
      title={editing ? undefined : `${title}. Click the name to rename.`}
      onClick={touchUi ? onSelect : undefined}
      {...chipHighlight("trail", trail.name, onHighlightChange)}
    >
      <span className="chip-swatch" style={{ background: trail.color }} aria-hidden />
      {editing ? (
        <input
          ref={inputRef}
          className="chip-edit"
          value={draft}
          aria-label={`Rename ${trail.name}`}
          onChange={(event) => onDraft(event.target.value)}
          onBlur={() => {
            if (skipBlurRef.current) {
              skipBlurRef.current = false;
              return;
            }
            onSave(inputRef.current?.value ?? draft);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              onSave((event.target as HTMLInputElement).value);
            }
            if (event.key === "Escape") {
              event.preventDefault();
              skipBlurRef.current = true;
              onCancel();
            }
          }}
        />
      ) : (
        <button type="button" className="chip-name" onClick={onEdit}>
          {trail.name}
        </button>
      )}
      {!editing && (
        <button
          type="button"
          className="chip-extent"
          aria-label={`Edit start and end of ${trail.name}`}
          title={`Edit start and end of ${trail.name}`}
          onClick={(event) => {
            event.stopPropagation();
            onEditExtent();
          }}
        >
          ↔
        </button>
      )}
      <button
        type="button"
        className="chip-remove"
        aria-label={`Remove ${trail.name}`}
        title={`Remove ${trail.name}`}
        onMouseDown={(event) => event.preventDefault()}
        onClick={(event) => {
          event.stopPropagation();
          onRemove();
        }}
      >
        ×
      </button>
    </span>
  );
}

function routeMarkerMode(show: boolean, latlng: [number, number][]): false | "ends" | "loop" {
  if (!show) return false;
  return isClosedLoop(latlng) ? "loop" : "ends";
}

function schematicLegend(
  markers: false | "ends" | "loop",
  annotations = true,
  hasGeography = false,
) {
  const base = annotations ? SCHEMATIC_LEGEND : hasGeography ? GEOGRAPHY_LEGEND : ROUTE_ONLY_LEGEND;
  if (markers === "loop") return `${base}; gold/green = combined start/finish`;
  if (markers === "ends") return `${base}; green/black dots = start/finish`;
  return base;
}

function groundingLayers(
  schematicUrl: string | null,
  routeReferenceUrl: string | null,
  satelliteUrl: string | null,
  maxRefs: number,
  latlng: [number, number][],
  showMarkers: boolean,
  annotations = true,
  hasGeography = false,
  satelliteMasked = false,
): GroundingLayer[] {
  if (!schematicUrl) return [];
  const markers = routeMarkerMode(showMarkers, latlng);
  return selectReferenceLayers(
    {
      role: "schematic",
      legend: schematicLegend(markers, annotations, hasGeography),
      dataUrl: schematicUrl,
    },
    routeReferenceUrl ? {
      role: "route-only",
      legend: `${schematicLegend(markers, false)}; white background; exact GPS geometry, gaps and endpoints; identical frame and scale to the schematic`,
      dataUrl: routeReferenceUrl,
    } : null,
    satelliteUrl ? {
      role: "satellite",
      legend: satelliteMasked ? SATELLITE_MASK_LEGEND : SATELLITE_LEGEND,
      dataUrl: satelliteUrl,
    } : null,
    maxRefs,
  );
}

function seedDismissed(incoming: string[], selected: string[], dismissed: Set<string>) {
  dismissed.clear();
  const keep = new Set(selected);
  for (const name of incoming) {
    if (!keep.has(name)) dismissed.add(name);
  }
}

function FeatureQueryHint({ label }: { label: string }) {
  return (
    <span className="feature-query" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      {label}
    </span>
  );
}

function CropRangeSlider({
  start,
  end,
  max,
  stops,
  onChange,
}: {
  start: number;
  end: number;
  max: number;
  stops: number[];
  onChange: (start: number, end: number) => void;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<"start" | "end" | null>(null);

  const startPct = max > 0 ? (start / max) * 100 : 0;
  const endPct = max > 0 ? (end / max) * 100 : 100;

  function valueFromClientX(clientX: number): number {
    const track = trackRef.current;
    if (!track || max <= 0) return 0;
    const rect = track.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    return Math.round(ratio * max);
  }

  function moveHandle(handle: "start" | "end", raw: number) {
    if (handle === "start") onChange(Math.max(0, Math.min(raw, end - 1)), end);
    else onChange(start, Math.min(max, Math.max(raw, start + 1)));
  }

  function beginDrag(handle: "start" | "end", event: ReactPointerEvent<HTMLElement>, moveNow = false) {
    event.preventDefault();
    event.stopPropagation();
    dragRef.current = handle;
    event.currentTarget.setPointerCapture(event.pointerId);
    if (moveNow) moveHandle(handle, valueFromClientX(event.clientX));
  }

  function onPointerMove(event: ReactPointerEvent<HTMLElement>) {
    if (!dragRef.current) return;
    moveHandle(dragRef.current, valueFromClientX(event.clientX));
  }

  function onPointerUp(event: ReactPointerEvent<HTMLElement>) {
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function onTrackPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).closest(".poster-crop-range-thumb")) return;
    const raw = valueFromClientX(event.clientX);
    const handle = Math.abs(raw - start) <= Math.abs(raw - end) ? "start" : "end";
    beginDrag(handle, event, true);
  }

  function onThumbKeyDown(handle: "start" | "end", event: ReactKeyboardEvent<HTMLButtonElement>) {
    const step = event.shiftKey ? Math.max(1, Math.round(max / 20)) : 1;
    let next: number | null = null;
    if (event.key === "ArrowLeft" || event.key === "ArrowDown") next = (handle === "start" ? start : end) - step;
    else if (event.key === "ArrowRight" || event.key === "ArrowUp") next = (handle === "start" ? start : end) + step;
    else if (event.key === "Home") next = handle === "start" ? 0 : start + 1;
    else if (event.key === "End") next = handle === "start" ? end - 1 : max;
    if (next == null) return;
    event.preventDefault();
    moveHandle(handle, next);
  }

  return (
    <div
      className="poster-crop-range"
      ref={trackRef}
      onPointerDown={onTrackPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <div className="poster-crop-range-track" aria-hidden="true">
        <div className="poster-crop-range-fill" style={{ left: `${startPct}%`, right: `${100 - endPct}%` }} />
        {stops.map((index) => (
          <span
            key={index}
            className="poster-crop-range-stop"
            style={{ left: `${max > 0 ? (index / max) * 100 : 0}%` }}
          />
        ))}
      </div>
      <button
        type="button"
        className="poster-crop-range-thumb is-start"
        style={{ left: `${startPct}%` }}
        aria-label="Crop start"
        aria-valuemin={0}
        aria-valuemax={end - 1}
        aria-valuenow={start}
        role="slider"
        onPointerDown={(event) => beginDrag("start", event)}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={(event) => onThumbKeyDown("start", event)}
      />
      <button
        type="button"
        className="poster-crop-range-thumb is-end"
        style={{ left: `${endPct}%` }}
        aria-label="Crop end"
        aria-valuemin={start + 1}
        aria-valuemax={max}
        aria-valuenow={end}
        role="slider"
        onPointerDown={(event) => beginDrag("end", event)}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={(event) => onThumbKeyDown("end", event)}
      />
    </div>
  );
}

type ModelRef = { role: string; legend?: string; dataUrl: string };

export type PosterSheetSnap = "peek" | "half" | "full";

const SHEET_ORDER: PosterSheetSnap[] = ["peek", "half", "full"];

type PosterWorkflowStep =
  | "crop"
  | "geography"
  | "on-map"
  | "annotations"
  | "themes"
  | "stats"
  | "output";

const MAP_WORKFLOW_STEPS = new Set<PosterWorkflowStep>(["crop", "on-map"]);

type Props = {
  activityId: number;
  defaultPeople?: string;
  activityLabel?: string;
  features: FeatureOption[];
  onClose: () => void;
  onCropChange?: (crop: [number, number][] | null) => void;
  onBreaksChange?: (breaks: number[]) => void;
  onStopsChange?: (stops: [number, number][]) => void;
  onPoisChange?: (pois: PosterPoi[]) => void;
  onNamedWaysChange?: (trails: NamedWay[]) => void;
  onNamedAreasChange?: (areas: NamedArea[]) => void;
  onWaysChange?: (ways: PosterWays | null) => void;
  onGeometryLoadingChange?: (loading: boolean) => void;
  onSchematicLayersChange?: (layers: ReturnType<typeof schematicLayersFromFeatureIds> | null) => void;
  onNeedSchematic?: () => void;
  onGeoMaskChange?: (mask: GeoMask | null) => void;
  onGeoOutlineChange?: (outline: {
    active: boolean;
    preview: boolean;
    kind: "polygon" | "rectangle";
    points: [number, number][];
    selected: number | null;
    rectPending: boolean;
  }) => void;
  onBindGeoEdit?: (handler: (edit: GeoEdit) => void) => void;
  onRouteOnlyChange?: (routeOnly: boolean) => void;
  stage: HTMLElement | null;
  perspectiveEnabled: boolean;
  refineFrom?: PosterRecord | null;
  dismissPoi?: { name: string; nonce: number } | null;
  dismissArea?: { name: string; nonce: number } | null;
  dismissTrail?: { name: string; nonce: number } | null;
  placeLandmark?: { name: string; lat: number; lng: number; nonce: number } | null;
  moveLandmark?: { name: string; lat: number; lng: number; nonce: number } | null;
  placeSection?: { name: string; start: number; end: number; nonce: number } | null;
  onEditTrailExtent?: (name: string) => void;
  renameTrail?: { name: string; next: string; nonce: number } | null;
  renameLandmark?: { name: string; next: string; nonce: number } | null;
  onHighlightChange?: (highlight: { kind: "area" | "trail" | "poi"; name: string } | null) => void;
  /** Fires once background requests and their gallery placeholders are registered. */
  onGenerationStarted?: (copy?: PosterRecord) => void;
  touchUi?: boolean;
  sheetSnap?: PosterSheetSnap | null;
  onSheetSnapChange?: (snap: PosterSheetSnap) => void;
  onSheetHeightChange?: (heightPx: number) => void;
};

const PerspectiveStudio = lazy(() => import("../perspective/PerspectiveStudio"));

export function PosterPanel({
  activityId,
  defaultPeople = "",
  activityLabel,
  features,
  onClose,
  onCropChange,
  onBreaksChange,
  onStopsChange,
  onPoisChange,
  onNamedWaysChange,
  onNamedAreasChange,
  onWaysChange,
  onGeometryLoadingChange,
  onSchematicLayersChange,
  onNeedSchematic,
  onGeoOutlineChange,
  onGeoMaskChange,
  onBindGeoEdit,
  onRouteOnlyChange,
  stage,
  perspectiveEnabled: enabledAtStartup,
  refineFrom: source,
  dismissPoi,
  dismissArea,
  dismissTrail,
  placeLandmark,
  moveLandmark,
  placeSection,
  onEditTrailExtent,
  renameTrail: renameTrailEvent,
  renameLandmark: renameLandmarkEvent,
  onHighlightChange,
  onGenerationStarted,
  touchUi = false,
  sheetSnap = null,
  onSheetSnapChange,
  onSheetHeightChange,
}: Props) {
  const catalog = FEATURE_CATALOG.map((item) => {
    const remote = features.find((feature) => feature.id === item.id);
    if (!remote) return item;
    return { ...item, ...remote, nearRouteM: remote.nearRouteM ?? item.nearRouteM };
  });
  const printSubmissions = useRef(new Map<Theme, { key: string; id: string }>());
  const savedPerspective = source?.styleId === "perspective" ? source : undefined;
  const savedFinish = savedPerspective?.perspective?.finish;
  const savedStats = savedFinish?.statSettings;
  // Early Perspective posters stored a free-form line without individual stat IDs.
  const [caption, setCaption] = useState(savedStats ? savedStats.caption : savedFinish?.stats || undefined);
  const refineFrom = savedPerspective ? null : source;
  const [perspectiveEnabled, setPerspectiveEnabled] = useState(enabledAtStartup);
  const [perspectiveOpen, setPerspectiveOpen] = useState(!!savedPerspective);
  const [startedPerspective, setStartedPerspective] = useState(!!savedPerspective);
  const [savingPerspective, setSavingPerspective] = useState(false);
  const [selectionLimit, setSelectionLimit] = useState<number>(MAX_THEME_SELECTIONS);
  useEffect(() => {
    let cancelled = false;
    fetchPosterQuota().then(quota => { if (!cancelled) {
      setSelectionLimit(quota.imageLimits.selections ?? Infinity);
      if (quota.perspectiveEnabled !== undefined) setPerspectiveEnabled(quota.perspectiveEnabled);
    } }).catch(() => {});
    return () => { cancelled = true; };
  }, []);
  const selectionLimitMessage = `Choose up to ${selectionLimit} AI theme and palette combinations.`;
  const seeded = useMemo(() => editorSeed(refineFrom), [refineFrom]);
  const [selectedChip, setSelectedChip] = useState<{ kind: "area" | "trail" | "poi"; name: string } | null>(null);
  const [context, setContext] = useState<PosterContext | null>(null);
  const [corridorOverride, setCorridorOverride] = useState<number | null>(() => {
    const extent = refineFrom?.proceduralExtent;
    return extent?.kind === "corridor" || extent?.kind === "ends" ? extent.corridorM : null;
  });
  const [geoScope, setGeoScope] = useState<GeoScope>(() => {
    const kind = refineFrom?.proceduralExtent?.kind;
    return kind === "ring" ? "polygon" : kind ?? "all";
  });
  const [polygon, setPolygon] = useState<OutlineHistory>(() => {
    const extent = refineFrom?.proceduralExtent;
    return { ...emptyOutline(), points: extent?.kind === "ring" ? extent.ring : [] };
  });
  const [rectangle, setRectangle] = useState<OutlineHistory>(emptyOutline);
  const [rectAnchor, setRectAnchor] = useState<LngLat | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectionError, setSelectionError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [geographyMode, setGeographyMode] = useState<"auto" | "manual">(() => seeded?.geographyMode ?? "auto");
  const [geographyResult, setGeographyResult] = useState<{ key: string; scene: GeographyScene } | null>(null);
  const [geographyError, setGeographyError] = useState<string | null>(null);
  const [geographyRetry, setGeographyRetry] = useState(0);
  const [geographyLayerLoading, setGeographyLayerLoading] = useState<string | null>(null);
  const [geographyLayerErrors, setGeographyLayerErrors] = useState<Record<string, string>>({});
  const automaticScene = useRef<{ key: string; scene: GeographyScene } | null>(null);
  const [featureIds, setFeatureIds] = useState<string[]>(() => seeded?.featureIds ?? DEFAULT_FEATURE_IDS);
  const [landmarkNearM, setLandmarkNearM] = useState<Record<string, number>>(() => ({
    ...defaultLandmarkNearM(),
    ...seeded?.landmarkNearM,
  }));
  const [nearDrafts, setNearDrafts] = useState<Record<string, string>>({});
  const dismissedAutoNames = useRef({ pois: new Set<string>(), trails: new Set<string>(), areas: new Set<string>() });
  const enabledFeatureIds = useRef<string[] | null>(null);
  const nearDebounce = useRef<number | null>(null);
  const [styleIds, setStyleIds] = useState<string[]>(() => {
    if (seeded?.styleIds?.length) return seeded.styleIds;
    if (refineFrom) return [styleIdFromRecord(refineFrom)];
    return [DEFAULT_POSTER_STYLE.id];
  });
  const [stylePrompt, setStylePrompt] = useState(seeded?.stylePrompt || DEFAULT_POSTER_STYLE.prompt);
  const [vibes, setVibes] = useState(seeded?.vibes ?? "");
  const [people, setPeople] = useState(seeded?.people ?? defaultPeople);
  const [peopleEnabled, setPeopleEnabled] = useState(seeded?.peopleEnabled ?? false);
  const [paletteIdsByStyle, setPaletteIdsByStyle] = useState<Record<string, string[]>>(
    () => seeded?.paletteIdsByStyle ?? {},
  );
  const { prints, printCount, modelSlots } = generationPlan(styleIds, paletteIdsByStyle);
  const needsModel = modelSlots.length > 0;
  const [activeStyleId, setActiveStyleId] = useState(
    () => seeded?.styleIds[0] ?? (refineFrom ? styleIdFromRecord(refineFrom) : DEFAULT_POSTER_STYLE.id),
  );
  const [activePlanKey, setActivePlanKey] = useState(() => {
    const id = seeded?.styleIds[0] ?? (refineFrom ? styleIdFromRecord(refineFrom) : DEFAULT_POSTER_STYLE.id);
    if (!id) return "";
    const paletteId = paletteIdsForStyle(styleById(id), seeded?.paletteIdsByStyle?.[id])[0];
    return planSlotKey(id, paletteId);
  });
  const [title, setTitle] = useState(seeded?.title ?? "");
  const [locationOverride, setLocationOverride] = useState<string | null>(seeded?.location ?? null);
  const [locationMode, setLocationMode] = useState<"place" | "coordinates">(seeded?.locationMode ?? "place");
  const [suggestedLocation, setSuggestedLocation] = useState("");
  const [locationStatus, setLocationStatus] = useState("");
  const placeLocation = locationInput(locationOverride ?? suggestedLocation);
  const [dateOverride, setDateOverride] = useState<string | null>(seeded?.dateOverride ?? null);
  const [sportOverride, setSportOverride] = useState<string | null>(seeded?.sportOverride ?? null);
  const [distanceOverrideMeters, setDistanceOverrideMeters] = useState<number | null>(seeded?.distanceOverrideMeters ?? null);
  const [distanceDraft, setDistanceDraft] = useState<string | null>(null);
  const [startPlace, setStartPlace] = useState("");
  const [finishPlace, setFinishPlace] = useState("");
  const [placesEdited, setPlacesEdited] = useState(false);
  const [statIds, setStatIds] = useState<string[]>(DEFAULT_STAT_IDS);
  const [statUnits, setStatUnits] = useState<StatUnits>("metric");
  const [labels, setLabels] = useState<string[]>(() => seeded?.labels ?? []);
  const [trailNames, setTrailNames] = useState<string[]>(() => seeded?.trailNames ?? []);
  const [trailAliases, setTrailAliases] = useState<Record<string, string>>({});
  const [editingTrail, setEditingTrail] = useState<string | null>(null);
  const [editingTrailName, setEditingTrailName] = useState("");
  const [editingLandmark, setEditingLandmark] = useState<string | null>(null);
  const [editingLandmarkName, setEditingLandmarkName] = useState("");
  const [areaNames, setAreaNames] = useState<string[]>(() => seeded?.areaNames ?? []);
  const allowRefineAutoNames = useRef(false);
  const [customPois, setCustomPois] = useState<PosterPoi[]>([]);
  const [customWays, setCustomWays] = useState<NamedWay[]>([]);
  const [cropStart, setCropStart] = useState(0);
  const [cropEnd, setCropEnd] = useState(1);
  const location = locationMode === "coordinates" ? cropCoordinates(context?.latlng ?? [], cropStart, cropEnd) : locationCaption(placeLocation);
  const [showRouteMarkers, setShowRouteMarkers] = useState(savedFinish?.showMarkers ?? seeded?.showRouteMarkers ?? true);
  const routeOnly = true; // Annotations are paused; retain saved annotation data for older posters.
  const [landmarkQuery, setLandmarkQuery] = useState("");
  const [lookingUp, setLookingUp] = useState(false);
  const [landmarkChoices, setLandmarkChoices] = useState<PosterPoi[] | null>(null);
  const [landmarkHint, setLandmarkHint] = useState<string | null>(null);
  const aspectRatio = seeded?.aspectRatio ?? DEFAULT_ASPECT_RATIO;
  const variants = DEFAULT_VARIANTS;
  const [schematicUrl, setSchematicUrl] = useState<string | null>(null);
  const [routeReferenceUrl, setRouteReferenceUrl] = useState<string | null>(null);
  const [satelliteUrl, setSatelliteUrl] = useState<string | null>(null);
  const [satelliteShot, setSatelliteShot] = useState<SatelliteFrame | null>(null);
  const satelliteShotRef = useRef<{ frame: SatelliteFrame; key: string } | null>(null);
  const referenceUpload = useRef(createReferenceUploadCache(uploadPosterReferences));
  const [, setModelRefs] = useState<ModelRef[]>([]);
  const [maxRefs, setMaxRefs] = useState(3);
  const [imageModels, setImageModels] = useState<ImageModelOption[]>([]);
  const [workflowStep, setWorkflowStep] = useState<PosterWorkflowStep>("themes");
  const [moreOptionsOpen, setMoreOptionsOpen] = useState(false);
  const [specs, setSpecs] = useState<Partial<Record<string, PosterSpec>>>({});
  const [planCosts, setPlanCosts] = useState<Partial<Record<string, number | null>>>(() => seeded?.planCosts ?? {});
  const [generating, setGenerating] = useState(false);
  const cropActivityId = useRef<number | null>(null);

  useEffect(() => {
    return () => onHighlightChange?.(null);
  }, [activityId]);
  const featureQuery = useMemo(
    () => contextFeatureQuery(featureIds, landmarkNearM, catalog),
    [featureIds, landmarkNearM, catalog],
  );

  useEffect(() => {
    let cancelled = false;
    void fetchPosterCapabilities().then((caps) => {
      if (cancelled) return;
      const configuredModel = uiImageModelFromCapabilities(caps.models, caps.defaultModel);
      const models = configuredModel ? [configuredModel] : [];
      setImageModels(models);
      setMaxRefs(minMaxReferences(models.map((model) => model.id), models) || caps.maxReferences);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const sheetMode = sheetSnap != null;
  /** New poster prompts use the model configured by OPENROUTER_IMAGE_MODEL. */
  const activeImageModelIds = imageModels.map((model) => model.id);
  const imageModelFor = (id: string) => imageModels.find((model) => model.id === id);

  // Reuse the map context when available. If the user switches while annotation
  // searches are pending, initialize from the route alone and ignore late results.
  const loadedMapQuery = useRef<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    const activityChanged = cropActivityId.current !== activityId;
    if (!activityChanged && (perspectiveOpen || loadedMapQuery.current === featureQuery)) {
      setLoading(false);
      return;
    }
    setLoading(true);
    if (activityChanged) {
      setContext(null);
      setError(null);
    }
    const request = perspectiveOpen
      ? fetchPosterRoute(activityId)
      : fetchPosterContext(activityId, featureIds, featureQuery);
    request
      .then((next) => {
        if (cancelled) return;
        loadedMapQuery.current = perspectiveOpen ? null : featureQuery;
        setContext(next);
        const incomingPois = next.pois.map((poi) => poi.name);
        const incomingTrails = (next.namedWays ?? []).map((trail) => trail.name);
        const incomingAreas = (next.namedAreas ?? []).map((area) => area.name);
        if (activityChanged) enabledFeatureIds.current = null;
        const newlyEnabled = addedFeatureIds(enabledFeatureIds.current, featureIds);
        enabledFeatureIds.current = featureIds;
        forgetDismissedForLayers(dismissedAutoNames.current.pois, next.pois, newlyEnabled);
        forgetDismissedForLayers(dismissedAutoNames.current.trails, next.namedWays ?? [], newlyEnabled);
        forgetDismissedForLayers(dismissedAutoNames.current.areas, next.namedAreas ?? [], newlyEnabled);
        if (activityChanged) {
          cropActivityId.current = activityId;
          setMoreOptionsOpen(false);
          setWorkflowStep("themes");
          if (refineFrom) onSheetSnapChange?.("half");
          setEditingTrail(null);
          setLandmarkQuery("");
          setLandmarkChoices(null);
          setLandmarkHint(null);
          if (refineFrom) {
            const restored = restoreEditor(refineFrom, next.latlng.length, {
              title: next.activity.name || "Ride",
              labels: [],
              trailNames: [],
              areaNames: [],
            });
            setGeographyMode(restored.geographyMode ?? "manual");
            setFeatureIds(restored.featureIds);
            enabledFeatureIds.current = restored.featureIds;
            allowRefineAutoNames.current = false;
            setLandmarkNearM({ ...defaultLandmarkNearM(catalog), ...restored.landmarkNearM });
            seedDismissed(incomingPois, restored.labels, dismissedAutoNames.current.pois);
            seedDismissed(incomingTrails, restored.trailNames, dismissedAutoNames.current.trails);
            seedDismissed(incomingAreas, restored.areaNames, dismissedAutoNames.current.areas);
            setLabels(restored.labels);
            setTrailNames(restored.trailNames);
            setTrailAliases(restored.trailAliases);
            setAreaNames(restored.areaNames);
            setCustomPois(restored.customPois);
            setCustomWays(restored.customWays);
            setCropStart(restored.cropStart);
            setCropEnd(restored.cropEnd);
            setShowRouteMarkers(restored.showRouteMarkers);

            setTitle(restored.title);
            setLocationOverride(restored.location ?? null);
            setLocationMode(restored.locationMode);
            setDateOverride(restored.dateOverride);
            setSportOverride(restored.sportOverride);
            setDistanceOverrideMeters(restored.distanceOverrideMeters);
            setStartPlace(restored.startPlace);
            setFinishPlace(restored.finishPlace);
            setPlacesEdited(restored.placesEdited);
            setStatIds(restored.statIds);
            setStatUnits(restored.statUnits);
            if (sheetSnap != null) {
              const keepStyleId = isTheme(refineFrom?.styleId) ? refineFrom.styleId : restored.styleIds.find((id) => id !== "custom") ?? "";
              const keepPalette = keepStyleId
                ? [isTheme(keepStyleId) && refineFrom?.paletteId
                    ? normalizePaletteId(styleById(keepStyleId), refineFrom.paletteId)
                    : restored.paletteIdsByStyle[keepStyleId]?.[0] ?? AUTO_PALETTE_ID]
                : [];
              setStyleIds(keepStyleId ? [keepStyleId] : []);
              setPaletteIdsByStyle(keepStyleId ? { [keepStyleId]: keepPalette } : {});
              setActiveStyleId(keepStyleId);
              setActivePlanKey(keepStyleId ? planSlotKey(keepStyleId, keepPalette[0]) : "");
            } else {
              setStyleIds(restored.styleIds);
              setPaletteIdsByStyle(restored.paletteIdsByStyle);
              const first =
                restored.styleIds[0] ?? (refineFrom ? styleIdFromRecord(refineFrom) : "");
              setActiveStyleId(first);
              setActivePlanKey(
                first
                  ? planSlotKey(first, restored.paletteIdsByStyle[first]?.[0] ?? AUTO_PALETTE_ID)
                  : "",
              );
            }
            setStylePrompt(restored.stylePrompt);
            setVibes(restored.vibes);
            setPeople(restored.people);
            setPeopleEnabled(restored.peopleEnabled);
            setSpecs({}); // Replan saved setups with the current reference images and prompt rules.
            setPlanCosts(restored.planCosts);
          } else {
            dismissedAutoNames.current.pois.clear();
            dismissedAutoNames.current.trails.clear();
            dismissedAutoNames.current.areas.clear();
            allowRefineAutoNames.current = false;
            setLabels(incomingPois);
            setTrailNames(incomingTrails);
            setAreaNames(incomingAreas);
            setTitle(savedStats?.ids.includes("title") ? savedFinish!.title : savedFinish?.title || next.activity.name || "Ride");
            setLocationOverride(savedStats?.ids.includes("location") ? savedFinish!.subtitle : savedFinish?.subtitle || null);
            setLocationMode(savedStats?.locationMode ?? "place");
            setDateOverride(savedStats?.date ?? null);
            setSportOverride(savedStats?.sport ?? null);
            setDistanceOverrideMeters(savedStats?.distanceMeters ?? null);
            setSuggestedLocation("");
            const crop = savedPerspective?.perspective?.camera.crop;
            const [start, end] = clampCrop(next.latlng.length, crop?.[0] ?? 0, crop?.[1] ?? next.latlng.length - 1);
            setCropStart(start);
            setCropEnd(end);
            setPlacesEdited(false);
            setStatIds(savedStats?.ids ?? (savedFinish ? [
              ...(savedFinish.title ? ["title"] : []),
              ...(savedFinish.subtitle ? ["location"] : []),
              ...(caption ? ["caption"] : []),
            ] : DEFAULT_STAT_IDS));
            setStatUnits(savedStats?.units ?? "metric");
            setPeople(savedStats?.people ?? defaultPeople);
            setPeopleEnabled(savedStats?.people != null);
            setStartPlace("");
            setFinishPlace("");
            setCustomPois([]);
            setCustomWays([]);
            setTrailAliases({});
          }
        } else {
          const last = Math.max(1, next.latlng.length - 1);
          setCropStart((start) => Math.min(start, last - 1));
          setCropEnd((end) => Math.min(Math.max(end, 1), last));
          if (!refineFrom || allowRefineAutoNames.current) {
            setLabels((current) => takeFreshNames(current, incomingPois, dismissedAutoNames.current.pois));
            setTrailNames((current) => takeFreshNames(current, incomingTrails, dismissedAutoNames.current.trails));
            setAreaNames((current) => takeFreshNames(current, incomingAreas, dismissedAutoNames.current.areas));
          }
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load image setup");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activityId, featureQuery, perspectiveOpen]);

  const croppedLatLng = useMemo(() => {
    if (!context?.latlng?.length) return [];
    return sliceTrack(context.latlng, cropStart, cropEnd);
  }, [context, cropStart, cropEnd]);
  const croppedRouteBreaks = useMemo(() => context
    ? sliceTrackBreaks(context.routeBreaks ?? [], context.latlng.length, cropStart, cropEnd) : [],
  [context, cropStart, cropEnd]);

  const corridorMeters = useMemo(() => {
    const limits = context?.corridor;
    if (!limits) return null;
    const clamp = (meters: number) => Math.min(limits.maxM, Math.max(limits.minM, meters));
    if (corridorOverride != null) return clamp(corridorOverride);
    const fullTrack = croppedLatLng.length === context.latlng.length;
    if (fullTrack) return clamp(limits.meters);
    return clamp(defaultCorridorM(croppedLatLng, isClosedLoop(croppedLatLng, croppedRouteBreaks)));
  }, [context, corridorOverride, croppedLatLng, croppedRouteBreaks]);

  const shapeRing = useMemo(() => {
    if (croppedLatLng.length < 2) return null;
    if (geoScope === "box") return rotatedBoxRing(croppedLatLng, shapePadM(croppedLatLng));
    if (geoScope === "hull") return convexHullRing(croppedLatLng, shapePadM(croppedLatLng));
    if (geoScope === "loop") return loopBandRing(croppedLatLng, 180);
    if (geoScope === "polygon") return polygon.points.length >= 3 ? polygon.points : null;
    if (geoScope === "rectangle") return rectangle.points.length >= 3 ? rectangle.points : null;
    return null;
  }, [croppedLatLng, geoScope, polygon.points, rectangle.points]);

  const editingOutline = geoScope === "polygon" || geoScope === "rectangle";
  const activeOutline = geoScope === "rectangle" ? rectangle : polygon;

  const onGeoOutlineChangeRef = useRef(onGeoOutlineChange);
  onGeoOutlineChangeRef.current = onGeoOutlineChange;
  useEffect(() => {
    onGeoOutlineChangeRef.current?.({
      active: editingOutline,
      preview: !editingOutline && (shapeRing?.length ?? 0) >= 3,
      kind: geoScope === "rectangle" ? "rectangle" : "polygon",
      points: editingOutline ? activeOutline.points : shapeRing ?? [],
      selected: editingOutline ? activeOutline.selected : null,
      rectPending: geoScope === "rectangle" && rectAnchor != null,
    });
  }, [editingOutline, geoScope, activeOutline, shapeRing, rectAnchor]);



  const polygonRef = useRef(polygon);
  const rectangleRef = useRef(rectangle);
  const rectAnchorRef = useRef(rectAnchor);
  const geoScopeRef = useRef(geoScope);
  polygonRef.current = polygon;
  rectangleRef.current = rectangle;
  rectAnchorRef.current = rectAnchor;
  geoScopeRef.current = geoScope;
  const polygonDrag = useRef<LngLat[] | null>(null);
  const rectResize = useRef<{ opposite: LngLat; base: LngLat[] } | null>(null);
  const rectDraftBase = useRef<LngLat[] | null>(null);

  const handleGeoEdit = useCallback((edit: GeoEdit) => {
    if (geoScopeRef.current === "polygon") {
      if (edit.type === "add") setPolygon((state) => appendOutlinePoint(state, [edit.lng, edit.lat]));
      else if (edit.type === "select") setPolygon((state) => ({ ...state, selected: edit.index }));
      else if (edit.type === "remove") setPolygon((state) => removeOutlinePoint(state, edit.index));
      else if (edit.type === "move-start") {
        polygonDrag.current = polygonRef.current.points.map((point) => [point[0], point[1]]);
      } else if (edit.type === "move") {
        setPolygon((state) =>
          liveOutline(
            state,
            state.points.map((point, index) => (index === edit.index ? [edit.lng, edit.lat] : point)),
            edit.index,
          ),
        );
      } else if (edit.type === "move-end") {
        const base = polygonDrag.current;
        polygonDrag.current = null;
        if (!base) return;
        setPolygon((state) =>
          pointsChanged(base, state.points) ? { ...state, past: [...state.past, base].slice(-50), future: [] } : state,
        );
      }
      return;
    }
    if (geoScopeRef.current !== "rectangle") return;
    if (edit.type === "select") setRectangle((state) => ({ ...state, selected: edit.index }));
    else if (edit.type === "rect-start") {
      rectDraftBase.current = rectangleRef.current.points.map((point) => [point[0], point[1]]);
      setRectAnchor([edit.lng, edit.lat]);
    } else if (edit.type === "rect-preview" && rectAnchorRef.current) {
      setRectangle((state) => liveOutline(state, rectangleRing(rectAnchorRef.current as LngLat, [edit.lng, edit.lat]), null));
    } else if (edit.type === "rect-commit" && rectAnchorRef.current) {
      const ring = rectangleRing(rectAnchorRef.current, [edit.lng, edit.lat]);
      const base = rectDraftBase.current ?? [];
      setRectAnchor(null);
      rectDraftBase.current = null;
      if (rectangleTooSmall(ring)) {
        setRectangle((state) => liveOutline(state, base, null));
        return;
      }
      setRectangle((state) => commitOutline({ ...state, points: base }, ring, null));
    } else if (edit.type === "move-start" && rectangleRef.current.points.length === 4) {
      const opposite = rectangleRef.current.points[(edit.index + 2) % 4];
      rectResize.current = {
        opposite: [opposite[0], opposite[1]],
        base: rectangleRef.current.points.map((point) => [point[0], point[1]]),
      };
    } else if (edit.type === "move" && rectResize.current) {
      const ring = rectangleRing([edit.lng, edit.lat], rectResize.current.opposite);
      setRectangle((state) => liveOutline(state, ring, null));
    } else if (edit.type === "move-end") {
      const resize = rectResize.current;
      rectResize.current = null;
      if (!resize) return;
      setRectangle((state) =>
        pointsChanged(resize.base, state.points) ? { ...state, past: [...state.past, resize.base].slice(-50), future: [] } : state,
      );
    }
  }, []);

  useEffect(() => {
    onBindGeoEdit?.(handleGeoEdit);
  }, [onBindGeoEdit, handleGeoEdit]);

  useEffect(() => {
    if (perspectiveOpen || (geoScope !== "polygon" && geoScope !== "rectangle")) return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target;
      if (target instanceof HTMLElement && target.closest("input, textarea, select, [contenteditable='true']")) return;
      const meta = event.metaKey || event.ctrlKey;
      const apply = geoScope === "polygon" ? setPolygon : setRectangle;
      if (meta && event.key.toLowerCase() === "z") {
        event.preventDefault();
        apply((state) => (event.shiftKey ? redoOutline(state) : undoOutline(state)));
      } else if (meta && event.key.toLowerCase() === "y") {
        event.preventDefault();
        apply(redoOutline);
      } else if (event.key === "Escape" && geoScope === "rectangle" && rectAnchorRef.current) {
        const base = rectDraftBase.current;
        setRectAnchor(null);
        rectDraftBase.current = null;
        if (base) setRectangle((state) => liveOutline(state, base, null));
      } else if ((event.key === "Backspace" || event.key === "Delete") && geoScope === "polygon") {
        setPolygon((state) => (state.selected == null ? state : removeOutlinePoint(state, state.selected)));
        event.preventDefault();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [geoScope, perspectiveOpen]);

  const stopIndexes = useMemo(() => {
    const last = Math.max(0, (context?.latlng.length ?? 1) - 1);
    return [...new Set((context?.stops ?? []).filter((index) => index >= 0 && index <= last))].sort((a, b) => a - b);
  }, [context]);

  const stopLatLng = useMemo(() => {
    if (!context?.latlng?.length) return [];
    return stopIndexes.map((index) => context.latlng[index]).filter(Boolean);
  }, [context, stopIndexes]);

  // context.pois arrive ranked by the API (kind weight minus distance);
  // user-added landmarks go first so they stay prominent in the prompt.
  const selectedPlaceNames = useMemo(() => new Set([...labels, ...areaNames]), [labels, areaNames]);

  const selectedPois = useMemo(() => {
    const suggested = (context?.pois ?? []).filter((poi) => selectedPlaceNames.has(poi.name));
    const ranked = prioritizeLabels(suggested, customPois);
    if (croppedLatLng.length < 2) return ranked;
    const customNames = new Set(customPois.map((poi) => poi.name.trim().toLowerCase()));
    return ranked.filter(
      (poi) =>
        customNames.has(poi.name.trim().toLowerCase()) ||
        isNearCroppedRoute(poi, croppedLatLng, nearRouteMForKind(poi.kind, landmarkNearM)),
    );
  }, [context, selectedPlaceNames, customPois, croppedLatLng, landmarkNearM]);

  const selectedNamedWays = useMemo(() => {
    const suggested = (context?.namedWays ?? []).filter((trail) => trailNames.includes(trail.name));
    const ranked = prioritizeLabels(suggested, customWays);
    const colored = assignTrailColors(ranked).map((trail) => applyTrailAlias(trail, trailAliases));
    if (!context?.latlng?.length) return colored;
    const [lo, hi] = clampCrop(context.latlng.length, cropStart, cropEnd);
    return colored
      .map((trail) => ({
        ...trail,
        routeSpans: shiftRouteSpans(trail.routeSpans, lo, hi),
      }))
      .filter((trail) => trail.routeSpans === undefined || trail.routeSpans.length > 0);
  }, [context, trailNames, customWays, cropStart, cropEnd, trailAliases]);

  const selectedNamedAreas = useMemo(() => {
    const areas = (context?.namedAreas ?? []).filter((area) => selectedPlaceNames.has(area.name));
    const nearRoute =
      croppedLatLng.length < 2
        ? areas
        : areas.filter((area) => isNearCroppedRoute(area, croppedLatLng, nearRouteMForKind(area.kind, landmarkNearM)));
    return assignAreaLetters(nearRoute);
  }, [context, selectedPlaceNames, croppedLatLng, landmarkNearM]);

  const posterPois = routeOnly ? EMPTY_POIS : selectedPois;
  const posterWays = routeOnly ? EMPTY_WAYS : selectedNamedWays;
  const posterAreas = routeOnly ? EMPTY_AREAS : selectedNamedAreas;
  const displayBbox = useMemo(() => {
    if (croppedLatLng.length < 2) return context?.bbox ?? null;
    return paddedBbox(croppedLatLng, [...posterPois, ...posterWays, ...posterAreas]);
  }, [context, croppedLatLng, posterPois, posterWays, posterAreas]);
  const groundingBbox = useMemo(() => {
    if (croppedLatLng.length < 2) return displayBbox;
    return schematicBbox(croppedLatLng, [...posterPois, ...posterWays, ...posterAreas], landmarkNearM);
  }, [croppedLatLng, posterPois, posterWays, posterAreas, displayBbox, landmarkNearM]);
  const geographyFrameKey = groundingBbox ? JSON.stringify([activityId, groundingBbox.flat().map(n => Number(n.toFixed(7))), aspectRatio, geographyMode]) : "";
  const geographyScene = geographyResult?.key === geographyFrameKey ? geographyResult.scene : null;
  const geographyAllowance = geographyScene ? automaticGeographyAllowance(geographyScene.profile, geographyScene.source) : null;
  const geographyPending = Boolean(geographyLayerLoading || (geographyFrameKey && !geographyScene && !geographyError));
  useEffect(() => {
    onGeometryLoadingChange?.(loading || geographyPending);
    return () => onGeometryLoadingChange?.(false);
  }, [loading, geographyPending, onGeometryLoadingChange]);
  useEffect(() => {
    if (perspectiveOpen || !geographyFrameKey) return;
    setGeographyLayerErrors({});
    if (geographyResult?.key === geographyFrameKey) return;
    let cancelled = false;
    setGeographyError(null);
    const timer = window.setTimeout(() => {
      const [id, bbox, aspect, mode] = JSON.parse(geographyFrameKey);
      // An explicit retry must rebuild instead of restoring the saved fallback again.
      const savedScene = geographyRetry === 0 && seeded?.geographyFrameKey === geographyFrameKey ? seeded.geographySceneId : undefined;
      void fetchPosterGeography(id, bbox, aspect, mode, savedScene, mode === "manual" && !savedScene
        ? { layers: featureIds.filter(id => id in GEOGRAPHY_BUCKETS && id !== "cemeteries") } : undefined).then(scene => {
        if (!cancelled) {
          if (mode === "auto") automaticScene.current = { key: geographyFrameKey, scene };
          setGeographyResult({ key: geographyFrameKey, scene });
        }
      }).catch((err: unknown) => {
        if (!cancelled) setGeographyError(err instanceof Error ? err.message : "Could not load geography");
      });
    }, 250);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [perspectiveOpen, geographyFrameKey, geographyRetry, GEOGRAPHY_VERSION]);
  useEffect(() => {
    setGeographyLayerLoading(null);
    if (perspectiveOpen || geographyMode !== "manual" || !geographyScene) return;
    const loaded = loadedGeographyIds(geographyScene);
    const id = featureIds.find(id => id in GEOGRAPHY_BUCKETS && id !== "cemeteries"
      && !loaded.includes(id) && !geographyLayerErrors[id]);
    if (!id) return;
    let cancelled = false;
    const [activity, bbox, aspect] = JSON.parse(geographyFrameKey);
    setGeographyLayerLoading(id);
    void fetchPosterGeography(activity, bbox, aspect, "manual", undefined, {
      layers: [id], baseSceneId: geographyScene.sceneId,
    }).then(scene => {
      if (!cancelled) setGeographyResult({ key: geographyFrameKey, scene });
    }).catch((err: unknown) => {
      if (!cancelled) setGeographyLayerErrors(current => ({ ...current,
        [id]: err instanceof Error ? err.message : "Could not load this layer" }));
    }).finally(() => { if (!cancelled) setGeographyLayerLoading(null); });
    return () => { cancelled = true; };
  }, [perspectiveOpen, geographyFrameKey, geographyScene, geographyMode, featureIds, geographyLayerErrors]);
  const geographyWays = useMemo(() => geographyScene
    ? { ...geographyScene.ways, cemeteries: context?.ways.cemeteries ?? { type: "FeatureCollection" as const, features: [] } }
    : null, [geographyScene, context?.ways.cemeteries]);
  const visibleWays = useMemo(() => {
    if (!geographyWays) return null;
    if (croppedLatLng.length < 2 || geoScope === "all") return geographyWays;
    if (geoScope === "corridor" || geoScope === "ends") {
      return clipWaysSoftThenHard(geographyWays, croppedLatLng, geoScope, { corridorM: corridorMeters });
    }
    if (shapeRing && shapeRing.length >= 3) {
      return clipWaysSoftThenHard(geographyWays, croppedLatLng, "ring", { ring: shapeRing });
    }
    return geographyWays;
  }, [geographyWays, croppedLatLng, corridorMeters, geoScope, shapeRing]);

  const satelliteMask = useMemo((): GeoMask | null => {
    return satelliteReferenceMask({
      queryBbox: geographyScene ? [[geographyScene.bbox[0], geographyScene.bbox[1]], [geographyScene.bbox[2], geographyScene.bbox[3]]] : groundingBbox,
      exactFrame: Boolean(geographyScene),
      track: context?.latlng,
      route: croppedLatLng,
      scope: geoScope === "corridor" || geoScope === "ends" ? geoScope : geoScope === "all" ? "all" : "ring",
      corridorM: corridorMeters,
      ring: shapeRing,
    });
  }, [context, groundingBbox, geographyScene, croppedLatLng, geoScope, shapeRing, corridorMeters]);
  const resolvedFeatureIds = useMemo(() => {
    const selected = geographyMode === "auto"
      ? [...Object.keys(GEOGRAPHY_BUCKETS).filter(id => id !== "cemeteries"), ...featureIds.filter(id => id === "cemeteries")]
      : featureIds;
    return visibleGeographyIds(visibleWays ?? {}, selected);
  }, [geographyMode, featureIds, visibleWays]);
  const hasGeographyLayers = resolvedFeatureIds.length > 0;
  const schematicLayers = useMemo(() => ({
    ...schematicLayersFromFeatureIds(resolvedFeatureIds, routeMarkerMode(showRouteMarkers, croppedLatLng)),
    labels: !routeOnly,
  }), [resolvedFeatureIds, showRouteMarkers, croppedLatLng, routeOnly]);

  useEffect(() => {
    onGeoMaskChange?.(satelliteMask);
  }, [satelliteMask, onGeoMaskChange]);
  const satelliteBbox = groundingBbox;

  const nearbyEndpoints = useMemo(() => isClosedLoop(croppedLatLng), [croppedLatLng]);

  const suggestedPlaces = useMemo(() => {
    if (croppedLatLng.length < 2) return { start: "", finish: "" };
    return {
      start: nearestPlaceName(selectedPois, selectedNamedAreas, croppedLatLng[0]),
      finish: nearestPlaceName(selectedPois, selectedNamedAreas, croppedLatLng[croppedLatLng.length - 1]),
    };
  }, [croppedLatLng, selectedPois, selectedNamedAreas]);

  useEffect(() => {
    if (placesEdited) return;
    setStartPlace(suggestedPlaces.start);
    setFinishPlace(nearbyEndpoints ? suggestedPlaces.start : suggestedPlaces.finish);
  }, [suggestedPlaces, nearbyEndpoints, placesEdited]);

  const samePlace = nearbyEndpoints;

  useEffect(() => {
    if (!context || cropActivityId.current !== activityId) return;
    let cancelled = false;
    setSuggestedLocation("");
    setLocationStatus("Finding location…");
    const timer = window.setTimeout(() => {
      void fetchPosterLocation(activityId, cropStart, cropEnd).then(result => {
        if (cancelled) return;
        setSuggestedLocation(result.location);
        setLocationStatus(result.resolved ? "" : "Place lookup unavailable. Enter a location.");
      }).catch(() => {
        if (!cancelled) setLocationStatus("Location lookup failed. Enter a location.");
      });
    }, 500);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [activityId, Boolean(context), cropStart, cropEnd]);

  const listedStats = useMemo((): FormattedStat[] => {
    const available = applyStatUnits(
      (context?.stats ?? []).filter((item) => item.id !== "title" && item.id !== "location"),
      context?.activity,
      statUnits,
    );
    const edited = available.map(stat => ({ ...stat, value: stat.id === "date" ? dateOverride ?? stat.value : stat.id === "sport" ? sportOverride ?? stat.value : stat.id === "distance" && distanceOverrideMeters !== null ? formatDistance(distanceOverrideMeters, statUnits) : stat.value }));
    if (caption !== undefined) edited.push({ id: "caption", label: "Saved stats", value: caption });
    return [{ id: "title", label: "Title", value: title }, ...edited, { id: "location", label: "Location", value: location.trim() }];
  }, [context, title, statUnits, location, dateOverride, sportOverride, distanceOverrideMeters, caption]);

  const selectedStats = useMemo(() => {
    return listedStats.filter((item) => statIds.includes(item.id) && (item.id === "title" || item.value));
  }, [listedStats, statIds]);

  const subtitle = useMemo(() => {
    return selectedStats
      .filter((item) => item.id !== "title" && item.id !== "location")
      .map((item) => item.value)
      .join(" · ");
  }, [selectedStats]);

  const peopleNames = useMemo(() => parsePeople(people, peopleEnabled), [people, peopleEnabled]);
  const posterStats = useMemo(() => {
    const stats = selectedStats.map((item) => ({ label: item.label, value: item.value }));
    if (peopleNames.length) stats.push({ label: "With", value: formatPeople(peopleNames) });
    return stats;
  }, [selectedStats, peopleNames]);

  useEffect(() => {
    onCropChange?.(croppedLatLng.length >= 2 ? croppedLatLng : null);
  }, [croppedLatLng, onCropChange]);

  useEffect(() => { onBreaksChange?.(croppedRouteBreaks); }, [croppedRouteBreaks, onBreaksChange]);

  useEffect(() => {
    onStopsChange?.(stopLatLng);
  }, [stopLatLng, onStopsChange]);

  useEffect(() => {
    onPoisChange?.(posterPois);
  }, [posterPois, onPoisChange]);

  useEffect(() => {
    onNamedWaysChange?.(posterWays);
  }, [posterWays, onNamedWaysChange]);

  useEffect(() => {
    onNamedAreasChange?.(posterAreas);
  }, [posterAreas, onNamedAreasChange]);

  useEffect(() => {
    onRouteOnlyChange?.(routeOnly);
  }, [routeOnly, onRouteOnlyChange]);

  useEffect(() => {
    onWaysChange?.(visibleWays);
  }, [visibleWays, onWaysChange]);

  useEffect(() => {
    onSchematicLayersChange?.(schematicLayers);
  }, [schematicLayers, onSchematicLayersChange]);

  const removePoi = useCallback((name: string) => {
    dismissedAutoNames.current.pois.add(name);
    setCustomPois((current) => current.filter((item) => item.name !== name));
    setLabels((current) => current.filter((item) => item !== name));
  }, []);

  const removeArea = useCallback((name: string) => {
    dismissedAutoNames.current.areas.add(name);
    setAreaNames((current) => current.filter((item) => item !== name));
  }, []);

  const removeTrail = useCallback((name: string) => {
    const source = trailSourceName(name, trailAliases);
    dismissedAutoNames.current.trails.add(source);
    setCustomWays((current) => current.filter((item) => item.name !== source));
    setTrailNames((current) => current.filter((item) => item !== source));
    setTrailAliases((current) => {
      if (!(source in current)) return current;
      const next = { ...current };
      delete next[source];
      return next;
    });
    setEditingTrail((current) => (current === name || current === source ? null : current));
  }, [trailAliases]);

  const renameTrail = useCallback(
    (from: string, to: string) => {
      const taken = selectedNamedWays.map((trail) => trail.name);
      const result = nextTrailAliases(from, to, trailAliases, taken);
      if ("error" in result) {
        setLandmarkHint(result.error);
        return false;
      }
      setTrailAliases(result.aliases);
      setLandmarkHint(`Renamed stretch to “${result.display}”`);
      setEditingTrail(null);
      return true;
    },
    [selectedNamedWays, trailAliases],
  );

  const renameLandmark = useCallback(
    (from: string, to: string) => {
      const key = from.trim().toLowerCase();
      const poi = selectedPois.find((item) => item.name.trim().toLowerCase() === key);
      if (!poi) return false;
      const result = renamedLandmark(poi, to, selectedPois.map((item) => item.name));
      if ("error" in result) {
        setLandmarkHint(result.error);
        return false;
      }
      const nextName = result.name;
      if (nextName === poi.name) {
        setEditingLandmark(null);
        return true;
      }
      dismissedAutoNames.current.pois.add(poi.name);
      dismissedAutoNames.current.pois.delete(nextName);
      setCustomPois((current) => {
        const match = current.findIndex((item) => item.name.trim().toLowerCase() === key);
        if (match < 0) return [...current, result];
        const copy = [...current];
        copy[match] = result;
        return copy;
      });
      setLabels((current) => {
        const next = current.map((item) => (item.trim().toLowerCase() === key ? nextName : item));
        return next.some((item) => item.trim().toLowerCase() === nextName.toLowerCase()) ? next : [...next, nextName];
      });
      setSelectedChip((current) =>
        current?.kind === "poi" && current.name.trim().toLowerCase() === key
          ? { kind: "poi", name: nextName }
          : current,
      );
      onHighlightChange?.(null);
      setLandmarkHint(`Renamed landmark to “${nextName}”`);
      setEditingLandmark(null);
      return true;
    },
    [selectedPois, onHighlightChange],
  );

  useEffect(() => {
    if (!dismissPoi?.name) return;
    removePoi(dismissPoi.name);
  }, [dismissPoi, removePoi]);

  useEffect(() => {
    if (!dismissArea?.name) return;
    removeArea(dismissArea.name);
  }, [dismissArea, removeArea]);

  useEffect(() => {
    if (!dismissTrail?.name) return;
    removeTrail(dismissTrail.name);
  }, [dismissTrail, removeTrail]);

  useEffect(() => {
    if (!placeLandmark?.name) return;
    const route = croppedLatLng.length >= 2 ? croppedLatLng : context?.latlng ?? [];
    const poi = userLandmark(
      placeLandmark.name,
      placeLandmark.lat,
      placeLandmark.lng,
      route,
      displayBbox ?? context?.bbox,
    );
    if (!poi) return;
    addCustom(poi);
    setLandmarkHint(`Added ${poi.name} on the schematic`);
  }, [placeLandmark]);

  useEffect(() => {
    if (!moveLandmark?.name) return;
    const route = croppedLatLng.length >= 2 ? croppedLatLng : context?.latlng ?? [];
    const bbox = displayBbox ?? context?.bbox;
    const key = moveLandmark.name.trim().toLowerCase();
    const existing =
      customPois.find((item) => item.name.trim().toLowerCase() === key) ??
      selectedPois.find((item) => item.name.trim().toLowerCase() === key) ??
      (context?.pois ?? []).find((item) => item.name.trim().toLowerCase() === key);
    const poi = existing
      ? relocateLandmark(existing, moveLandmark.lat, moveLandmark.lng, route, bbox)
      : userLandmark(moveLandmark.name, moveLandmark.lat, moveLandmark.lng, route, bbox);
    if (!poi) return;
    const name = existing?.name ?? poi.name;
    setCustomPois((current) => {
      const match = current.findIndex((item) => item.name.trim().toLowerCase() === key);
      const next = { ...poi, name };
      if (match >= 0) {
        const copy = [...current];
        copy[match] = next;
        return copy;
      }
      return [...current, next];
    });
    dismissedAutoNames.current.pois.delete(name);
    setLabels((current) => (current.includes(name) ? current : [...current, name]));
    setLandmarkHint(`Moved ${name}`);
  }, [moveLandmark]);

  useEffect(() => {
    if (!placeSection?.name || !context?.latlng?.length) return;
    const [lo] = clampCrop(context.latlng.length, cropStart, cropEnd);
    const start = lo + Math.min(placeSection.start, placeSection.end);
    const end = lo + Math.max(placeSection.start, placeSection.end);
    const source = trailSourceName(placeSection.name, trailAliases);
    const existing = selectedNamedWays.find((trail) => trailSourceName(trail.name, trailAliases) === source);
    const way = existing
      ? resizedNamedWay({ ...existing, name: source }, start, end, context.latlng, displayBbox ?? context.bbox)
      : userNamedWay(source, start, end, context.latlng, displayBbox ?? context.bbox);
    if (!way) return;
    addCustomWay(way);
    setTrailNames((current) => (current.includes(source) ? current : [...current, source]));
    dismissedAutoNames.current.trails.delete(source);
    setLandmarkHint(existing ? `Updated the extent of “${placeSection.name}”` : `Named “${way.name}” on the schematic`);
  }, [placeSection]);

  useEffect(() => {
    if (!renameTrailEvent?.name) return;
    renameTrail(renameTrailEvent.name, renameTrailEvent.next);
  }, [renameTrailEvent, renameTrail]);

  useEffect(() => {
    if (!renameLandmarkEvent?.name) return;
    renameLandmark(renameLandmarkEvent.name, renameLandmarkEvent.next);
  }, [renameLandmarkEvent, renameLandmark]);

  useEffect(
    () => () => {
      onCropChange?.(null);
      onBreaksChange?.([]);
      onStopsChange?.([]);
      onWaysChange?.(null);
      onSchematicLayersChange?.(null);
      onGeoMaskChange?.(null);
    },
    [onCropChange, onBreaksChange, onStopsChange, onWaysChange, onSchematicLayersChange, onGeoMaskChange],
  );

  // Perspective captures its own Alpine imagery and route pass.
  const prepareMapReferences = needsModel && !perspectiveOpen;
  useEffect(() => {
    if (!prepareMapReferences || croppedLatLng.length < 2 || !groundingBbox) {
      setSchematicUrl(null);
      setRouteReferenceUrl(null);
      setSatelliteUrl(null);
      return;
    }
    const renderStart = performance.now();
    try {
      setRouteReferenceUrl(renderSchematicDataUrl({
        latlng: croppedLatLng,
        routeBreaks: croppedRouteBreaks,
        bbox: groundingBbox,
        aspectRatio,
        silhouette: true,
        layers: { routeMarkers: routeMarkerMode(showRouteMarkers, croppedLatLng) },
      }));
      setSchematicUrl(
        renderSchematicDataUrl({
          latlng: croppedLatLng,
          routeBreaks: croppedRouteBreaks,
          bbox: groundingBbox,
          ways: visibleWays ?? undefined,
          pois: posterPois,
          namedWays: posterWays,
          namedAreas: posterAreas,
          aspectRatio,
          layers: schematicLayers,
        }),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not render schematic");
    } finally {
      performance.clearMeasures("schematic.render-and-png");
      performance.measure("schematic.render-and-png", { start: renderStart, end: performance.now() });
    }
  }, [prepareMapReferences, visibleWays, croppedLatLng, croppedRouteBreaks, groundingBbox, posterPois, posterWays, posterAreas, aspectRatio, schematicLayers, showRouteMarkers]);

  useEffect(() => {
    if (!prepareMapReferences || croppedLatLng.length < 2 || !satelliteBbox || maxRefs < 3) {
      satelliteShotRef.current = null;
      setSatelliteShot(null);
      setSatelliteUrl(null);
      return;
    }
    satelliteShotRef.current = null;
    setSatelliteShot(null);
    setSatelliteUrl(null);
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void snapshotTiles(
        {
          source: "satellite",
          bbox: satelliteBbox,
          aspectRatio,
        },
        controller.signal,
      )
        .then((shot) => {
          if (controller.signal.aborted) return;
          satelliteShotRef.current = { frame: shot, key: JSON.stringify([satelliteBbox, aspectRatio]) };
          setSatelliteShot(shot);
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted || (err instanceof DOMException && err.name === "AbortError")) return;
          satelliteShotRef.current = null;
          setSatelliteShot(null);
          setSatelliteUrl(null);
        });
    }, SATELLITE_SNAPSHOT_DELAY_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [prepareMapReferences, croppedLatLng, satelliteBbox, aspectRatio, maxRefs]);

  useEffect(() => {
    const shot = satelliteShot;
    if (!prepareMapReferences || !shot || croppedLatLng.length < 2) return;
    let cancelled = false;
    void renderMaskedSatellite(shot, {
      latlng: croppedLatLng,
      routeBreaks: croppedRouteBreaks,
      routeMarkers: routeMarkerMode(showRouteMarkers, croppedLatLng),
      mask: satelliteMask,
    })
      .then((url) => {
        if (!cancelled) setSatelliteUrl(url);
      })
      .catch(() => {
        if (!cancelled) setSatelliteUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [prepareMapReferences, satelliteShot, satelliteMask, croppedLatLng, croppedRouteBreaks, showRouteMarkers]);

  useEffect(() => {
    if (!prepareMapReferences) return;
    const layers = groundingLayers(
      schematicUrl,
      routeReferenceUrl,
      satelliteUrl,
      maxRefs,
      croppedLatLng,
      showRouteMarkers,
      !routeOnly,
      hasGeographyLayers,
      maskIsActive(satelliteMask),
    );
    if (!layers.length) {
      setModelRefs([]);
      return;
    }
    let cancelled = false;
    void renderContactSheets(layers, maxRefs, aspectRatio).then((packed) => {
      if (!cancelled) setModelRefs(packed);
    });
    return () => {
      cancelled = true;
    };
  }, [
    prepareMapReferences,
    schematicUrl,
    routeReferenceUrl,
    satelliteUrl,
    maxRefs,
    aspectRatio,
    showRouteMarkers,
    croppedLatLng,
    routeOnly,
    hasGeographyLayers,
    satelliteMask,
  ]);


  async function ensureSatellite(includeRoute = true): Promise<string | null> {
    if (maxRefs < (includeRoute ? 3 : 2) || croppedLatLng.length < 2 || !satelliteBbox) return null;
    try {
      const key = JSON.stringify([satelliteBbox, aspectRatio]);
      const cached = satelliteShotRef.current;
      let shot = cached?.key === key ? cached.frame : null;
      if (!shot) {
        shot = await snapshotTiles({
          source: "satellite",
          bbox: satelliteBbox,
          aspectRatio,
        });
        satelliteShotRef.current = { frame: shot, key };
        setSatelliteShot(shot);
      }
      return await renderMaskedSatellite(shot, {
        includeRoute,
        latlng: croppedLatLng,
        routeBreaks: croppedRouteBreaks,
        routeMarkers: routeMarkerMode(showRouteMarkers, croppedLatLng),
        mask: satelliteMask,
      });
    } catch {
      return null;
    }
  }

  async function buildGrounding(): Promise<GroundingLayer[]> {
    const satellite = await ensureSatellite();
    return groundingLayers(
      schematicUrl,
      routeReferenceUrl,
      satellite,
      maxRefs,
      croppedLatLng,
      showRouteMarkers,
      !routeOnly,
      hasGeographyLayers,
      maskIsActive(satelliteMask),
    );
  }

  function templateRequest(packed: Awaited<ReturnType<typeof renderContactSheets>>, referenceBatchId: string, slot: { styleId: string; paletteId: string }) {
    const style = styleById(slot.styleId);
    const base = {
      referenceBatchId,
      activity: {
        name: context!.activity.name,
        sportType: context!.activity.sportType,
        isLoop: isClosedLoop(croppedLatLng, croppedRouteBreaks),
      },
      routeMarkers: {
        enabled: showRouteMarkers,
        mode: isClosedLoop(croppedLatLng, croppedRouteBreaks) ? "loop" as const : "start-finish" as const,
        startName: startPlace.trim() || undefined,
        finishName: (samePlace ? startPlace : finishPlace).trim() || undefined,
      },
      title,
      subtitle,
      stats: posterStats,
      people: peopleNames,
      aspectRatio,
      geography: catalog
        .filter(
          (item) =>
            (item.group === "geography" || item.id === "cemeteries") && resolvedFeatureIds.includes(item.id),
        )
        .map((item) => ({ id: item.id, label: item.label })),
      pois: posterPois,
      namedWays: posterWays,
      namedAreas: posterAreas,
      routeOnly,
      grounding: packed.map((sheet, index) => ({
        index: index + 1,
        role: sheet.role,
        legend: sheet.legend,
      })),
    };
    return {
      ...base,
      style: styleForTemplate(style, slot.paletteId),
      customStylePrompt: style.id === "custom" ? stylePrompt : undefined,
      vibes: vibes.trim() || undefined,
    };
  }

  function generationRequest(slot: { key: string; styleId: string; paletteId: string }, model: string, batchId: string) {
    const job = { ...slot, model, style: styleById(slot.styleId) };
    return {
      activityId,
      featureIds,
      labels: posterPois.map((poi) => poi.name),
      stats: posterStats,
      styleId: job.styleId,
      paletteId: job.paletteId,
      stylePrompt:
        job.style.id === "custom"
          ? stylePrompt
          : resolveStyleColor(job.style, job.paletteId).prompt,
      aspectRatio,
      batchId,
      model: job.model,
      variants,
      editor: captureCurrentSetup(),
    };
  }

  function captureCurrentSetup() {
    return captureEditorSnapshot({
      geographyMode,
      routeDetail: false,
      detailScope: "none",
      geographyPolicyVersion: geographyScene?.policyVersion,
      geographySceneId: geographyScene?.sceneId,
      geographyFrameKey,
      featureIds,
      landmarkNearM,
      labels,
      trailNames,
      trailAliases,
      areaNames,
      customPois,
      customWays,
      cropStart,
      cropEnd,
      showRouteMarkers,
      routeOnly,
      title,
      location: locationOverride,
      locationMode,
      dateOverride,
      sportOverride,
      distanceOverrideMeters,
      startPlace,
      finishPlace,
      placesEdited,
      sharedPlace: null,
      statIds,
      statUnits,
      people,
      peopleEnabled,
      aspectRatio,
      styleIds,
      stylePrompt,
      vibes,
      paletteIdsByStyle,
      imageModelIds: activeImageModelIds,
      variants,
      specs,
      planCosts,
    });
  }

  async function renderPrints(sceneId: string) {
    const extent: ProceduralExtent = (geoScope === "corridor" || geoScope === "ends") && corridorMeters != null
      ? { kind: geoScope, corridorM: corridorMeters }
      : shapeRing ? { kind: "ring", ring: shapeRing } : { kind: "all" };
    // The API renders one theme at a time. Keep IDs through partial failures so
    // retrying a mixed selection reuses any prints that already reached the gallery.
    for (const [styleId, palettes] of prints) {
      const request = {
        activityId, sceneId, styleId, palettes, extent,
        title: statIds.includes("title") ? title : "",
        subtitle: [subtitle, peopleNames.length ? formatPeople(peopleNames) : ""].filter(Boolean).join(" · "),
        location: statIds.includes("location") ? location : "",
        editor: { ...captureCurrentSetup(), styleIds: [styleId], paletteIdsByStyle: { [styleId]: palettes } },
      };
      const key = JSON.stringify(request);
      const prior = printSubmissions.current.get(styleId);
      const submissionId = prior?.key === key ? prior.id : crypto.randomUUID();
      printSubmissions.current.set(styleId, { key, id: submissionId });
      noteArrivedPosters(await generateProceduralPosters({ ...request, submissionId }));
    }
  }

  async function handleGenerate() {
    if (!geographyScene || geographyIncomplete || !context || generating || !styleIds.length) return;
    if (needsModel && (!activeImageModelIds.length || !title.trim())) return;
    if (modelSlots.length > selectionLimit) { setSelectionError(selectionLimitMessage); return; }
    setError(null);
    setGenerating(true);
    try {
      if (prints.size) {
        if (!geographyScene.sceneId || croppedLatLng.length < 2) return;
        await renderPrints(geographyScene.sceneId);
      }
      if (needsModel) await submitModelJobs(modelSlots);
      printSubmissions.current.clear();
      onGenerationStarted?.();
    } catch (error) {
      if (error instanceof ExpiredMapSceneError) {
        automaticScene.current = null;
        setGeographyResult(current => current?.scene.sceneId === geographyScene.sceneId ? null : current);
        setGeographyRetry(n => n + 1);
      }
      setError(error instanceof Error ? error.message : "Generation failed.");
    } finally {
      setGenerating(false);
    }
  }

  async function submitModelJobs(slots: typeof modelSlots) {
    const tasks = slots.flatMap(slot => activeImageModelIds.map(model => beginGeneration({
      activityId, title: title.trim() || "New image", styleId: slot.styleId, paletteId: slot.paletteId,
      model, variants: variantCount(variants, imageModelFor(model)?.maxImages),
    })));
    const submissionId = crypto.randomUUID();
    const batchId = refineFrom ? refineFrom.batchId || refineFrom.posterId : submissionId;
    // The upload is the only preparation that needs an open browser. The backend owns all provider work.
    let payload: Promise<Parameters<typeof submitPosterBatch>[0]> | undefined;
    const submit = async () => {
      payload ??= (async () => {
        const packed = await renderContactSheets(await buildGrounding(), maxRefs, aspectRatio);
        const uploaded = await referenceUpload.current(packed.map(sheet => sheet.dataUrl));
        return { submissionId, jobs: slots.flatMap(slot => activeImageModelIds.map(model => {
          const plan = templateRequest(packed, uploaded.referenceBatchId, slot);
          const generate = generationRequest(slot, model, batchId);
          return { plan, generate: { ...generate, referenceBatchId: uploaded.referenceBatchId } };
        })) };
      })().catch(error => { payload = undefined; throw error; });
      await submitPosterBatch(await payload);
    };
    let retrying: Promise<void> | undefined;
    tasks.forEach(task => task.setRetry(() => retrying ??= submit()
      .then(() => { tasks.forEach(task => task.dismiss()); })
      .finally(() => { retrying = undefined; })));
    try {
      await submit();
      tasks.forEach(task => task.finish());
    } catch (error) {
      tasks.forEach(task => task.finish(error));
      throw error;
    }
  }

  async function handleLookup(event: FormEvent) {
    event.preventDefault();
    const query = landmarkQuery.trim();
    if (!query || !context || lookingUp) return;
    setLookingUp(true);
    setLandmarkHint(null);
    setLandmarkChoices(null);
    try {
      const found = await lookupPosterLandmark({
        query,
        activityId,
        bbox: displayBbox ?? context.bbox,
        latlng: croppedLatLng,
      });
      if (found.picked) {
        addCustom(found.picked);
        setLandmarkQuery("");
        setLandmarkHint(`Added ${found.picked.name}`);
      } else if (found.candidates.length) {
        setLandmarkChoices(found.candidates);
        setLandmarkHint("Several matches — pick one.");
      } else {
        setLandmarkHint(found.warnings[0] ?? "No location found for that name.");
      }
    } catch (err) {
      setLandmarkHint(err instanceof Error ? err.message : "Landmark lookup failed");
    } finally {
      setLookingUp(false);
    }
  }

  function addCustom(poi: PosterPoi) {
    setCustomPois((current) =>
      current.some((item) => item.name.toLowerCase() === poi.name.toLowerCase()) ? current : [...current, poi],
    );
    dismissedAutoNames.current.pois.delete(poi.name);
    setLabels((current) => (current.includes(poi.name) ? current : [...current, poi.name]));
    setLandmarkChoices(null);
  }

  function addCustomWay(way: NamedWay) {
    setCustomWays((current) => {
      const index = current.findIndex((item) => item.name.toLowerCase() === way.name.toLowerCase());
      if (index < 0) return [...current, way];
      const next = [...current];
      next[index] = way;
      return next;
    });
  }

  function toggleFeature(id: string) {
    if (refineFrom) allowRefineAutoNames.current = true;
    setFeatureIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  }

  function changeGeographyMode(mode: "auto" | "manual") {
    if (!geographyFrameKey) { setGeographyMode(mode); return; }
    if (mode === "manual" && geographyScene) {
      const key = JSON.stringify([...JSON.parse(geographyFrameKey).slice(0, 3), "manual"]);
      setFeatureIds(current => [...current.filter(id => !(id in GEOGRAPHY_BUCKETS)), ...resolvedFeatureIds]);
      setGeographyResult({ key, scene: geographyScene });
    } else if (mode === "auto") {
      const key = JSON.stringify([...JSON.parse(geographyFrameKey).slice(0, 3), "auto"]);
      if (automaticScene.current?.key === key) setGeographyResult(automaticScene.current);
    }
    setGeographyMode(mode);
  }

  function landmarkNearValue(id: string, fallback?: number) {
    return landmarkNearM[id] ?? fallback ?? 100;
  }

  function commitLandmarkNear(id: string, raw: string) {
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) {
      setNearDrafts((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
      return;
    }
    const meters = clampNearRouteM(parsed);
    setLandmarkNearM((current) => (current[id] === meters ? current : { ...current, [id]: meters }));
    setNearDrafts((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
  }

  function draftLandmarkNear(id: string, raw: string) {
    setNearDrafts((current) => ({ ...current, [id]: raw }));
    if (nearDebounce.current != null) window.clearTimeout(nearDebounce.current);
    nearDebounce.current = window.setTimeout(() => commitLandmarkNear(id, raw), 450);
  }

  function styleForTemplate(style: ReturnType<typeof styleById>, selectedPaletteId: string) {
    if (style.id === "custom") {
      return {
        id: style.id,
        label: style.label,
        prompt: stylePrompt,
        palette: [] as string[],
        typography: style.typography,
        openPalette: false,
      };
    }
    const resolved = resolveStyleColor(style, selectedPaletteId);
    return {
      id: style.id,
      label: style.label,
      prompt: resolved.prompt,
      palette: resolved.palette,
      typography: style.typography,
      openPalette: resolved.openPalette,
    };
  }

  function dropSlot(styleId: string, paletteId: string) {
    const key = planSlotKey(styleId, paletteId);
    const isDefault = paletteId === defaultPaletteId(styleById(styleId));
    const legacyKey = planSlotKey(styleId, AUTO_PALETTE_ID);
    setSpecs((current) => {
      if (!current[key] && !(isDefault && (current[legacyKey] || current[styleId]))) return current;
      const next = { ...current };
      delete next[key];
      if (isDefault) {
        delete next[styleId];
        delete next[legacyKey];
      }
      return next;
    });
    setPlanCosts((current) => {
      if (!(key in current) && !(isDefault && (legacyKey in current || styleId in current))) return current;
      const next = { ...current };
      delete next[key];
      if (isDefault) {
        delete next[styleId];
        delete next[legacyKey];
      }
      return next;
    });
  }

  function acceptSelections(nextStyles: string[], nextPalettes: Record<string, string[]>) {
    if (!canChangeThemeSelections(modelSlots.length,
      generationPlan(nextStyles, nextPalettes).modelSlots.length, selectionLimit)) {
      setSelectionError(selectionLimitMessage);
      return false;
    }
    setSelectionError(null);
    return true;
  }

  function togglePalette(styleId: string, paletteId: string) {
    const style = styleById(styleId);
    const current = paletteIdsForStyle(style, paletteIdsByStyle[styleId]);
    const selected = togglePaletteSelection(current, paletteId,
      modelSlots.length, isTheme(styleId) ? Infinity : selectionLimit);
    if (!selected.length) {
      toggleStyle(styleId);
      return;
    }
    const next = paletteIdsForStyle(style, selected);
    if (next.length === current.length && next.every((id, index) => id === current[index])) return;
    if (!acceptSelections(styleIds, { ...paletteIdsByStyle, [styleId]: next })) return;
    setPaletteIdsByStyle((map) => ({ ...map, [styleId]: next }));
    for (const id of current) {
      if (!next.includes(id)) dropSlot(styleId, id);
    }
    const added = !current.includes(paletteId) && next.includes(paletteId);
    const active = parsePlanSlotKey(activePlanKey);
    if (added) {
      setActiveStyleId(styleId);
      setActivePlanKey(planSlotKey(styleId, paletteId));
    } else if (active.styleId === styleId && !next.includes(active.paletteId)) {
      setActivePlanKey(planSlotKey(styleId, next[0]));
    }
  }

  function toggleStyle(id: string) {
    if (!styleIds.includes(id) && !acceptSelections([...styleIds, id],
      { ...paletteIdsByStyle, [id]: paletteIdsForStyle(styleById(id), [AUTO_PALETTE_ID]) })) return;
    setSelectionError(null);
    setStyleIds((current) => {
      if (current.includes(id)) {
        const next = current.filter((item) => item !== id);
        setActiveStyleId((active) => (active === id ? next[0] ?? "" : active));
        setPaletteIdsByStyle((map) => {
          const copy = { ...map };
          delete copy[id];
          return copy;
        });
        for (const paletteId of paletteIdsForStyle(styleById(id), paletteIdsByStyle[id])) {
          dropSlot(id, paletteId);
        }
        const first = next[0];
        setActivePlanKey(
          first ? planSlotKey(first, paletteIdsForStyle(styleById(first), paletteIdsByStyle[first])[0]) : "",
        );
        return next;
      }
      setActiveStyleId(id);
      if (id === "custom" && !stylePrompt) {
        const from = styleById(activeStyleId);
        if (from.prompt) setStylePrompt(from.prompt);
      }
      const palettes = paletteIdsForStyle(styleById(id), [AUTO_PALETTE_ID]);
      setPaletteIdsByStyle((map) => ({ ...map, [id]: palettes }));
      setActivePlanKey(planSlotKey(id, palettes[0]));
      return [...current, id];
    });
  }

  function applyExamplePalette(styleId: string, paletteId: string) {
    const nextPalette = normalizePaletteId(styleById(styleId), paletteId);
    if (!acceptSelections(styleIds.includes(styleId) ? styleIds : [...styleIds, styleId],
      { ...paletteIdsByStyle, [styleId]: [nextPalette] })) return;
    for (const id of styleIds) {
      if (id !== styleId) continue;
      for (const previous of paletteIdsForStyle(styleById(id), paletteIdsByStyle[id])) {
        if (id !== styleId || previous !== nextPalette) dropSlot(id, previous);
      }
    }
    setStyleIds((current) => current.includes(styleId) ? current : [...current, styleId]);
    setPaletteIdsByStyle((current) => ({ ...current, [styleId]: [nextPalette] }));
    setActiveStyleId(styleId);
    setActivePlanKey(planSlotKey(styleId, nextPalette));
  }

  const showEditor = context != null && cropActivityId.current === activityId;
  const featuresRefreshing = (loading || geographyPending) && showEditor;
  const lastIndex = Math.max(1, (context?.latlng.length ?? 2) - 1);
  const croppedKm = trackDistanceM(croppedLatLng, croppedRouteBreaks);
  const busy = generating;
  const geographyIncomplete = geographyPending || Object.keys(geographyLayerErrors).some(id => featureIds.includes(id));
  const needsTrack = prints.size > 0 && croppedLatLng.length < 2;
  const planDisabledHint = (() => {
    if (geographyIncomplete) return geographyLayerLoading ? "Map layers are loading…" : "A selected map layer could not load. Retry it in Geography.";
    if (geographyError) return "Map detail could not load. Open Geography to retry.";
    if (!geographyScene || (prints.size && !geographyScene.sceneId)) return "Preparing map detail…";
    if (generating) return null;
    if (!styleIds.length) return "Select a theme before generating.";
    if (needsTrack) return "Select a route with at least two points.";
    if (needsModel && !title.trim()) return "Add a title in Stats before generating.";
    if (needsModel && !activeImageModelIds.length) return "Waiting for the image model…";
    return geographyScene.completeness === "fallback" ? "Detailed map data is temporarily unavailable. A generalized background will be used." : null;
  })();
  const generateCount = printCount + modelSlots.length * activeImageModelIds.reduce((sum, id) => {
    const maxImages = imageModelFor(id)?.maxImages;
    return sum + variantCount(variants, maxImages);
  }, 0);
  const editingCustom = styleIds.includes("custom");

  function applyCrop(nextStart: number, nextEnd: number) {
    if (!context) return;
    const radius = snapRadius(context.latlng.length);
    const lo = nextStart === cropStart ? nextStart : snapIndex(nextStart, stopIndexes, radius);
    const hi = nextEnd === cropEnd ? nextEnd : snapIndex(nextEnd, stopIndexes, radius);
    const [start, end] = clampCrop(context.latlng.length, lo, hi);
    // Discard a stale projection without fetching terrain as the crop handles move.
    if (!perspectiveOpen && (start !== cropStart || end !== cropEnd)) setStartedPerspective(false);
    setCropStart(start);
    setCropEnd(end);
  }

  const themeExamples = <ThemeExamples single={false} disabled={busy} selectedStyleIds={styleIds}
    paletteIdsByStyle={paletteIdsByStyle} onTogglePalette={(id, paletteId) => {
      if (!styleIds.includes(id)) applyExamplePalette(id, paletteId);
      else togglePalette(id, paletteId);
    }} onToggleTheme={toggleStyle} onSelectTheme={toggleStyle} onApplyPalette={applyExamplePalette} />;
  const themeSelection = (
    <div className="theme-selection-groups">
      <p className="muted">Mix themes from both sections. Each selected palette creates one poster.</p>
      <ThemeSections groups={THEME_GROUPS} aiStatus={<>
        {needsModel && <AISelectionCount count={modelSlots.length} limit={selectionLimit} />}
        {modelSlots.length === selectionLimit && <p className="muted">
          To switch palettes at the limit, choose another palette in a theme with one selected.
        </p>}
        {(selectionError || modelSlots.length > selectionLimit) &&
          <p className="error" role="alert">{selectionError || selectionLimitMessage}</p>}
      </>}>
        {group => (
          <div className="theme-card-grid">
            {group.styles.map((style) => {
              const active = styleIds.includes(style.id);
              const hasPalettes = showsPalettePicker(style);
              const selected = paletteIdsForStyle(style, paletteIdsByStyle[style.id]);
              return <ThemeChoiceCard key={style.id} label={style.label} selected={active} onToggle={() => toggleStyle(style.id)}>
                {hasPalettes && <>
                  <div className="subheading">Palette</div>
                  <PaletteChips label={`${style.label} palettes`} choices={paletteChoices(style)}
                    selected={selected} onToggle={id => togglePalette(style.id, id)}/>
                </>}
              </ThemeChoiceCard>;
            })}
          </div>
        )}
      </ThemeSections>
    </div>
  );
  const labelCount = selectedPois.length + selectedNamedWays.length + selectedNamedAreas.length;
  const showOnMapStep =
    sheetMode &&
    !routeOnly &&
    (selectedNamedAreas.length > 0 || selectedNamedWays.length > 0 || selectedPois.length > 0);
  const workflowSteps = useMemo(() => {
    const steps: { id: PosterWorkflowStep; label: string; beta?: boolean }[] = [
      { id: "themes", label: "Themes" },
      { id: "stats", label: "Stats" },
    ];
    if (showOnMapStep) steps.push({ id: "on-map", label: "On map" });
    if (!sheetMode) {
      steps.push({ id: "output", label: "Output" });
    }
    return steps;
  }, [showOnMapStep, sheetMode]);
  const panelCrop = context && showEditor ? clampCrop(context.latlng.length, cropStart, cropEnd) : undefined;
  const savedCrop = savedPerspective?.perspective?.camera.crop;
  const useSavedView = savedPerspective && (!panelCrop || !savedCrop ||
    (panelCrop[0] === savedCrop[0] && panelCrop[1] === savedCrop[1]));
  const panelTitle = context?.activity.name ?? activityLabel ?? savedPerspective?.title ?? "Create an image";
  const peekStatus =
    loading && !showEditor
      ? "Loading activity…"
      : generating
        ? "Submitting…"
        : showEditor
          ? `${formatKm(croppedKm)}${!routeOnly && labelCount ? ` · ${labelCount} label${labelCount === 1 ? "" : "s"}` : ""}`
          : "";

  const sheetDrag = useRef<{ y: number; snap: PosterSheetSnap } | null>(null);
  const panelRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!sheetMode || !onSheetHeightChange) return;
    const el = panelRef.current;
    if (!el) return;
    const notify = () => onSheetHeightChange(el.getBoundingClientRect().height);
    notify();
    const observer = new ResizeObserver(notify);
    observer.observe(el);
    return () => observer.disconnect();
  }, [sheetMode, sheetSnap, onSheetHeightChange, showEditor, loading, error, workflowStep, moreOptionsOpen]);

  useEffect(() => {
    if (!sheetMode || workflowStep === "crop" || workflowStep === "geography") return;
    if (workflowSteps.some((step) => step.id === workflowStep)) return;
    setWorkflowStep("themes");
  }, [sheetMode, workflowStep, workflowSteps]);

  function selectWorkflowStep(id: PosterWorkflowStep) {
    setWorkflowStep(id);
    setMoreOptionsOpen(id === "crop" || id === "geography");
    panelRef.current?.querySelector(".poster-body")?.scrollTo(0, 0);
    if (!onSheetSnapChange) return;
    if (MAP_WORKFLOW_STEPS.has(id)) {
      if (sheetSnap !== "half") onSheetSnapChange("half");
    } else if (sheetSnap !== "full") {
      onSheetSnapChange("full");
    }
  }

  function workflowPane(step: PosterWorkflowStep) {
    if (!sheetMode) return "";
    return `poster-workflow-pane${workflowStep === step ? " is-active" : ""}`;
  }

  function nudgeSheet(delta: number) {
    if (!sheetSnap || !onSheetSnapChange) return;
    const index = SHEET_ORDER.indexOf(sheetSnap);
    const next = SHEET_ORDER[Math.max(0, Math.min(SHEET_ORDER.length - 1, index + delta))];
    if (next && next !== sheetSnap) onSheetSnapChange(next);
  }

  function onSheetPointerDown(event: ReactPointerEvent<HTMLButtonElement>) {
    if (!sheetSnap) return;
    sheetDrag.current = { y: event.clientY, snap: sheetSnap };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onSheetPointerUp(event: ReactPointerEvent<HTMLButtonElement>) {
    const drag = sheetDrag.current;
    sheetDrag.current = null;
    if (!drag || !onSheetSnapChange) return;
    const dy = drag.y - event.clientY;
    if (Math.abs(dy) < 10) {
      nudgeSheet(sheetSnap === "full" ? -1 : 1);
      return;
    }
    if (dy > 48) nudgeSheet(1);
    else if (dy < -48) nudgeSheet(-1);
  }

  const statsSection = (
    <PosterSection
      title="Stats on image"
      accordion={!sheetMode}
      open
      showTitle={perspectiveOpen || !sheetMode}
      className={perspectiveOpen ? "ps-stats" : workflowPane("stats")}
    >
      <div className="poster-unit-toggle" role="group" aria-label="Units">
        <span className="poster-unit-label">Units</span>
        <div className="poster-unit-options">
          <label className="check">
            <input type="radio" name="poster-stat-units" value="metric" disabled={busy} checked={statUnits === "metric"} onChange={() => { setStatUnits("metric"); setDistanceDraft(null); }} />
            Metric
          </label>
          <label className="check">
            <input type="radio" name="poster-stat-units" value="imperial" disabled={busy} checked={statUnits === "imperial"} onChange={() => { setStatUnits("imperial"); setDistanceDraft(null); }} />
            Imperial
          </label>
        </div>
      </div>
      {listedStats.map((stat) => stat.id === "distance" ? (
        <div key={stat.id} className="poster-stat-edit-row">
          <label className="check">
            <input type="checkbox" checked={statIds.includes(stat.id)} disabled={busy} onChange={(event) => setStatIds(current => event.target.checked ? [...current, stat.id] : current.filter(id => id !== stat.id))} />
            Distance
          </label>
          <input className="search" type="number" min="0" step="0.1" aria-label="Display distance" disabled={busy}
            value={distanceDraft ?? Number.parseFloat(stat.value).toFixed(1)}
            onChange={(event) => {
              setDistanceDraft(event.target.value);
              const meters = distanceToMeters(event.target.valueAsNumber, statUnits);
              if (meters !== null) setDistanceOverrideMeters(meters);
            }}
            onBlur={() => setDistanceDraft(null)} />
          <span>{statUnits === "imperial" ? "mi" : "km"}</span>
          {distanceOverrideMeters !== null && <button type="button" className="chip" aria-label="Use recorded distance" title="Use recorded distance" disabled={busy} onClick={() => { setDistanceOverrideMeters(null); setDistanceDraft(null); }}>↺</button>}
        </div>
      ) : stat.id === "caption" || stat.id === "title" || stat.id === "date" || stat.id === "sport" || stat.id === "location" ? (
        <div key={stat.id} className="poster-stat-edit-row">
          <label className="check">
            <input type="checkbox" checked={statIds.includes(stat.id)} disabled={busy} onChange={(event) => setStatIds(current => event.target.checked ? [...current, stat.id] : current.filter(id => id !== stat.id))} />
            {stat.label}
          </label>
          <input className="search" aria-label={stat.id === "location" && locationMode === "coordinates" ? "Display coordinates" : `Display ${stat.id}`}
            value={stat.id === "location" && locationMode === "place" ? placeLocation : stat.value} maxLength={stat.id === "caption" ? 160 : stat.id === "location" ? 200 : stat.id === "title" ? undefined : 80} disabled={busy}
            readOnly={stat.id === "location" && locationMode === "coordinates"}
            placeholder={stat.id === "location" ? locationMode === "coordinates" ? "Coordinates unavailable" : "City, Region, Country" : undefined}
            onChange={(event) => stat.id === "caption" ? setCaption(event.target.value) : stat.id === "title" ? setTitle(event.target.value) : stat.id === "date" ? setDateOverride(event.target.value) : stat.id === "sport" ? setSportOverride(event.target.value) : setLocationOverride(event.target.value)} />
        </div>
      ) : (
        <label key={stat.id} className="check">
          <input
            type="checkbox"
            checked={statIds.includes(stat.id)}
            onChange={() =>
              setStatIds((current) =>
                current.includes(stat.id)
                  ? current.filter((id) => id !== stat.id)
                  : [...current, stat.id],
              )
            }
          />
          {stat.label}
          {stat.value ? ` — ${stat.value}` : ""}
        </label>
      ))}
      <div className="chip-row" role="group" aria-label="Location format">
        <button type="button" className={`chip ${locationMode === "place" ? "on" : ""}`} aria-pressed={locationMode === "place"} disabled={busy} onClick={() => setLocationMode("place")}>Place name</button>
        <button type="button" className={`chip ${locationMode === "coordinates" ? "on" : ""}`} aria-pressed={locationMode === "coordinates"} disabled={busy} onClick={() => setLocationMode("coordinates")}>Coordinates</button>
      </div>
      {locationMode === "coordinates" && <p className="muted">Coordinates of the selected route’s midpoint.</p>}
      {locationMode === "place" && locationOverride === null && locationStatus && <p className="muted">{locationStatus}</p>}
      {locationMode === "place" && locationOverride !== null && <button type="button" className="chip" onClick={() => setLocationOverride(null)}>Use suggested location</button>}
      <label className="check">
        <input type="checkbox" checked={peopleEnabled} disabled={busy} onChange={(event) => setPeopleEnabled(event.target.checked)} />
        Include people on image
      </label>
      <label className="poster-field">
        People (optional)
        <textarea
          rows={2}
          value={people}
          maxLength={PEOPLE_INPUT_MAX}
          disabled={busy || !peopleEnabled}
          placeholder="Alex, Jordan, Sam"
          aria-label="People who did this activity"
          aria-describedby="poster-people-help"
          onChange={(event) => setPeople(event.target.value)}
        />
      </label>
      <p id="poster-people-help" className="muted">Enter a comma-separated list of names.</p>
      {peopleEnabled && people && <button type="button" className="text-btn" disabled={busy} onClick={() => setPeople("")}>Clear people</button>}
      <p className="muted" aria-label="Current stats">{posterStats.map(stat => stat.label === "With" ? `With ${stat.value}` : stat.value).filter(Boolean).join(" · ") || "No stats selected"}</p>
    </PosterSection>
  );

  const cropControls = (<>
    {sheetMode ? (
      <CropRangeSlider
        start={cropStart}
        end={cropEnd}
        max={lastIndex}
        stops={stopIndexes}
        onChange={applyCrop}
      />
    ) : (
      <>
        <label className="poster-crop-row">
          <span>Start</span>
          <input
            type="range"
            min={0}
            max={lastIndex - 1}
            list="poster-crop-stops"
            value={cropStart}
            onChange={(event) => applyCrop(Number(event.target.value), cropEnd)}
          />
        </label>
        <label className="poster-crop-row">
          <span>End</span>
          <input
            type="range"
            min={1}
            max={lastIndex}
            list="poster-crop-stops"
            value={cropEnd}
            onChange={(event) => applyCrop(cropStart, Number(event.target.value))}
          />
        </label>
        <datalist id="poster-crop-stops">
          {stopIndexes.map((index) => (
            <option key={index} value={index} />
          ))}
        </datalist>
      </>
    )}
    <p className={`muted${sheetMode ? " poster-crop-meta" : ""}`}>
      {formatKm(croppedKm)}
      {stopIndexes.length
        ? ` · snaps to ${stopIndexes.length} pause${stopIndexes.length === 1 ? "" : "s"}`
        : ""}
    </p>
  </>);
  const markerControl = (
    <label className="check">
      <input
        type="checkbox"
        checked={showRouteMarkers}
        onChange={(event) => setShowRouteMarkers(event.target.checked)}
      />
      Start / finish markers
    </label>
  );
  const modeSwitch = (savedPerspective || perspectiveEnabled) && (
        <div className="composer-mode sheet-from-half" role="group" aria-label="Poster view">
          <button type="button" aria-pressed={!perspectiveOpen} disabled={busy || savingPerspective}
            onClick={() => setPerspectiveOpen(false)}>Map</button>
          <button type="button" aria-pressed={perspectiveOpen} disabled={busy || savingPerspective || (!savedPerspective && showEditor && croppedLatLng.length < 2)}
            onClick={() => {
              setStartedPerspective(true);
              setPerspectiveOpen(true);
              onSheetSnapChange?.("half");
            }}>Perspective</button>
        </div>
      );

  return (
    <aside
      ref={panelRef}
      className={`panel poster-panel${sheetMode ? " is-sheet" : ""}${perspectiveOpen ? " is-perspective" : ""}`}
      data-sheet={sheetSnap ?? undefined}
      aria-busy={busy || savingPerspective || undefined}
    >
      {sheetMode ? (
        <div className="poster-sheet-chrome">
          <button
            type="button"
            className="poster-sheet-handle"
            aria-label="Resize image editor"
            onPointerDown={onSheetPointerDown}
            onPointerUp={onSheetPointerUp}
          >
            <span />
          </button>
          <div className="poster-sheet-peek">
            <div className="poster-sheet-peek-text">
              <strong>{panelTitle}</strong>
              {perspectiveOpen ? <p className="muted">Perspective</p> : peekStatus ? (
                <p className="muted feature-query-block">
                  {loading && !showEditor ? <span className="spinner" aria-hidden="true" /> : null}
                  {peekStatus}
                </p>
              ) : null}
            </div>
          </div>
          {modeSwitch}
          {!perspectiveOpen && showEditor && context && sheetSnap !== "peek" && (
            <>
            <nav className="poster-workflow-nav" aria-label="Image editor">
              {workflowSteps.map((step) => (
                <button
                  key={step.id}
                  type="button"
                  className={workflowStep === step.id ? "on" : undefined}
                  aria-current={workflowStep === step.id ? "step" : undefined}
                  disabled={busy}
                  onClick={() => selectWorkflowStep(step.id)}
                >
                  {step.label}
                  {step.beta ? <span className="beta-mark">Beta</span> : null}
                </button>
              ))}
              <button
                type="button"
                className={`poster-more-toggle${workflowStep === "crop" || workflowStep === "geography" ? " on" : ""}`}
                aria-expanded={moreOptionsOpen}
                aria-controls="poster-more-options"
                disabled={busy}
                onClick={() => setMoreOptionsOpen((open) => !open)}
              >
                More <span aria-hidden="true">{moreOptionsOpen ? "−" : "+"}</span>
              </button>
            </nav>
            {moreOptionsOpen && (
              <nav id="poster-more-options" className="poster-workflow-nav poster-secondary-nav" aria-label="Route and map options">
                {([{ id: "crop", label: "Crop" }, { id: "geography", label: "Geography" }] as const).map((step) => (
                  <button key={step.id} type="button" className={workflowStep === step.id ? "on" : undefined}
                    aria-current={workflowStep === step.id ? "step" : undefined} disabled={busy}
                    onClick={() => selectWorkflowStep(step.id)}>{step.label}</button>
                ))}
              </nav>
            )}
            </>
          )}
        </div>
      ) : (
        <div className="panel-block poster-head">
          <div>
            <div className="eyebrow">Composer</div>
            <strong>{panelTitle}</strong>
          </div>
          <button type="button" className="text-btn" disabled={savingPerspective} onClick={onClose}>
            Close
          </button>
        </div>
      )}
      {!sheetMode && modeSwitch}
      {perspectiveOpen && !useSavedView && !panelCrop && (
        <div className="panel-block sheet-from-half">
          {error ? <p className="error">{error}</p> : <ComposerLoading>Loading route…</ComposerLoading>}
        </div>
      )}
      {startedPerspective && stage && (useSavedView || panelCrop) && (
        <Suspense fallback={perspectiveOpen && <div className="panel-block sheet-from-half"><ComposerLoading>Opening Perspective…</ComposerLoading></div>}>
          <PerspectiveStudio
            sheetMode={sheetMode}
            key={savedPerspective?.posterId ?? activityId}
            showMarkers={showRouteMarkers}
            markerControl={markerControl}
            cropControls={perspectiveOpen && panelCrop ? cropControls : null}
            stage={stage} active={perspectiveOpen} activityId={activityId}
            selectionLimit={selectionLimit}
            savedPoster={savedPerspective}
            crop={useSavedView ? undefined : panelCrop}
            statsSection={perspectiveOpen && showEditor ? statsSection : null}
            text={showEditor ? {
              title: statIds.includes("title") ? title : "",
              subtitle: statIds.includes("location") ? location : "",
              stats: [subtitle, formatPeople(peopleNames)].filter(Boolean).join(" · "),
              statSettings: {
                ids: statIds, units: statUnits, locationMode, date: dateOverride,
                sport: sportOverride, distanceMeters: distanceOverrideMeters,
                people: peopleEnabled ? people : null, caption,
              },
            } : undefined}
            onBusy={setSavingPerspective}
            onDone={copy => onGenerationStarted?.(copy)}
          />
        </Suspense>
      )}
      {!perspectiveOpen && <>
      {loading && !showEditor && (
        <div className="panel-block sheet-from-half">
          <ComposerLoading>Loading activity…</ComposerLoading>
        </div>
      )}
      {error && (
        <div className="panel-block sheet-from-half">
          <p className="error">{error}</p>
        </div>
      )}
      {showEditor && context && (
        <>
        <fieldset className="poster-body poster-editor-fieldset" disabled={busy}>
          {refineFrom ? (
            <div className="panel-block sheet-from-half">
              <p className="muted">
                Setup restored. Adjust and generate a new image.
              </p>
            </div>
          ) : null}
          <PosterSection
            title="Crop track"
            accordion={!sheetMode}
            open
            showTitle={!sheetMode}
            className={workflowPane("crop")}
          >
            {cropControls}
            {markerControl}
            <div className="poster-place-fields">
              {samePlace ? (
                <input
                  className="search"
                  value={startPlace}
                  aria-label="Start / finish location"
                  placeholder="Start / finish location"
                  onChange={(event) => {
                    const value = event.target.value;
                    setPlacesEdited(true);
                    setStartPlace(value);
                    setFinishPlace(value);
                  }}
                />
              ) : (
                <>
                  <input
                    className="search"
                    value={startPlace}
                    aria-label="Start location"
                    placeholder="Start location"
                    onChange={(event) => {
                      setPlacesEdited(true);
                      setStartPlace(event.target.value);
                    }}
                  />
                  <input
                    className="search"
                    value={finishPlace}
                    aria-label="Finish location"
                    placeholder="Finish location"
                    onChange={(event) => {
                      setPlacesEdited(true);
                      setFinishPlace(event.target.value);
                    }}
                  />
                </>
              )}
            </div>
            {showRouteMarkers && <p className="muted">
              {isClosedLoop(croppedLatLng, croppedRouteBreaks)
                ? "One shared start / finish marker."
                : "Green start · black finish."}
            </p>}
          </PosterSection>

          <PosterSection
            title="Geography"
            accordion={!sheetMode}
            showTitle={!sheetMode}
            className={workflowPane("geography")}
            hint={featuresRefreshing ? <FeatureQueryHint label="Preparing map detail…" /> : undefined}
          >
            <p className="muted">{geographyMode === "auto" ? <>
              Map detail adapts to the poster scale.
              {geographyScene && <> Scale: <strong>{geographyScene.profile.charAt(0).toUpperCase() + geographyScene.profile.slice(1)}</strong>.</>}
            </> : "Choose map layers. Detail adapts to the poster scale."}</p>
            {geographyScene?.source === "natural-earth" && <p className="muted">Overview map: small local features may be missing.</p>}
            {geographyPending && <p role="status" className="muted">Preparing map detail…</p>}
            {geographyError && <p role="alert">{geographyError} <button type="button" className="text-btn" onClick={() => setGeographyRetry(n => n + 1)}>Retry</button></p>}
            {geographyScene?.warnings.length ? <p role="status" className="muted">
              {geographyScene.warnings.join(" · ")}
              {geographyScene.completeness === "fallback" && <> <button type="button" className="text-btn" onClick={() => {
                setGeographyResult(null);
                setGeographyRetry(n => n + 1);
              }}>Retry detailed map</button></>}
            </p> : null}
            <details open={geographyMode === "manual" || undefined}>
              <summary>Advanced geography</summary>
              <label className="check"><input type="checkbox" checked={geographyMode === "auto"} disabled={!geographyScene} onChange={event => changeGeographyMode(event.target.checked ? "auto" : "manual")} />Choose map detail automatically</label>
              {geographyMode === "manual" && <button type="button" className="text-btn" onClick={() => changeGeographyMode("auto")}>Reset to automatic</button>}
              {geographyMode === "auto" ? (
                <>
                  <p className="muted">Wide maps use simplified detail. Extent sets the map boundary.</p>
                  {geographyAllowance && <p className="muted" role="status">
                    This filter allows: {geographyAllowance.categories.join(", ")}. {geographyAllowance.detail}
                  </p>}
                </>
              ) : (
                <div className="poster-geo-grid">
                  {catalog
                    .filter((item) => item.group === "geography")
                    .map((item) => (
                      <label key={item.id} className="check">
                        <input
                          type="checkbox"
                          aria-label={item.label}
                          checked={featureIds.includes(item.id)}
                          onChange={() => toggleFeature(item.id)}
                        />
                        <span>{item.label}
                        {geographyLayerLoading === item.id && <span role="status" className="poster-geo-note muted">Loading…</span>}
                        {geographyScene && featureIds.includes(item.id) && loadedGeographyIds(geographyScene).includes(item.id)
                          && !visibleGeographyIds(geographyScene.ways, [item.id]).length
                          && <span className="poster-geo-note muted">No features at this scale.</span>}
                        {geographyLayerErrors[item.id] && <span role="alert" className="poster-geo-note muted">
                          {geographyLayerErrors[item.id]} <button type="button" onClick={() => setGeographyLayerErrors(current => {
                            const next = { ...current }; delete next[item.id]; return next;
                          })}>Retry</button>
                        </span>}
                        </span>
                      </label>
                    ))}
                </div>
              )}
            </details>
            <label className="poster-field">
              Extent
              <select
                aria-label="Background geography"
                value={geoScope}
                onChange={(event) => {
                  const id = event.target.value as GeoScope;
                  setGeoScope(id);
                  if (id === "rectangle") setRectAnchor(null);
                  if (id === "polygon" || id === "rectangle" || id === "box" || id === "hull" || id === "loop") {
                    onNeedSchematic?.();
                  }
                }}
              >
                {GEO_SCOPES.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
            <p className="muted">
              {geoScope === "loop" && croppedLatLng.length >= 2 && !shapeRing
                ? "Requires a closed route."
                : GEO_SCOPES.find((item) => item.id === geoScope)?.hint}
            </p>
            {geoScope !== "all" &&
              croppedLatLng.length >= 2 &&
              (geoScope === "corridor" || geoScope === "ends" || (shapeRing?.length ?? 0) >= 3) && (
              <p className="muted">
                Map and satellite extend {formatCorridorM(outerExpandM(croppedLatLng))} beyond this boundary.
              </p>
            )}
            {(geoScope === "corridor" || geoScope === "ends") && context?.corridor && corridorMeters != null && (
              <label className="corridor-range">
                <span className="corridor-range-label">
                  <span>{geoScope === "ends" ? "Middle of the route" : "Around the route"}</span>
                  <span>
                    {formatCorridorM(corridorMeters)}
                    {geoScope === "ends" ? ` · ends ${formatCorridorM(endRadiusM(corridorMeters))}` : ""}
                  </span>
                </span>
                <input
                  type="range"
                  min={context.corridor.minM}
                  max={context.corridor.maxM}
                  step={50}
                  value={corridorMeters}
                  onChange={(event) => setCorridorOverride(Number(event.target.value))}
                />
              </label>
            )}
            {(geoScope === "polygon" || geoScope === "rectangle") && (
              <div className="geo-polygon-actions">
                <button
                  type="button"
                  className="text-btn"
                  disabled={activeOutline.past.length === 0}
                  onClick={() => (geoScope === "polygon" ? setPolygon(undoOutline) : setRectangle(undoOutline))}
                >
                  Undo
                </button>
                <button
                  type="button"
                  className="text-btn"
                  disabled={activeOutline.future.length === 0}
                  onClick={() => (geoScope === "polygon" ? setPolygon(redoOutline) : setRectangle(redoOutline))}
                >
                  Redo
                </button>
                {geoScope === "polygon" && (
                  <button
                    type="button"
                    className="text-btn"
                    disabled={polygon.selected == null}
                    onClick={() => setPolygon((state) => (state.selected == null ? state : removeOutlinePoint(state, state.selected)))}
                  >
                    Remove
                  </button>
                )}
                <button
                  type="button"
                  className="text-btn"
                  disabled={activeOutline.points.length === 0 && rectAnchor == null}
                  onClick={() => {
                    if (geoScope === "polygon") setPolygon((state) => commitOutline(state, [], null));
                    else {
                      setRectAnchor(null);
                      setRectangle((state) => commitOutline(state, [], null));
                    }
                  }}
                >
                  Clear
                </button>
                <span className="muted">
                  {geoScope === "polygon"
                    ? polygon.points.length < 3
                      ? `${polygon.points.length} of 3 points`
                      : polygon.selected == null
                        ? `${polygon.points.length} points`
                        : `Point ${polygon.selected + 1} selected`
                    : rectAnchor
                      ? "Click the opposite corner"
                      : rectangle.points.length >= 4
                        ? "Drag a corner to resize"
                        : "Click the first corner"}
                </span>
              </div>
            )}
          </PosterSection>

          {showOnMapStep && (
            <PosterSection
              title="On map"
              accordion={!sheetMode}
              open
              showTitle={!sheetMode}
              className={workflowPane("on-map")}
            >
              <div className="chip-row">
                {selectedNamedAreas.map((area) => (
                  <LandmarkChip
                    key={`area-${area.name}`}
                    kind="area"
                    name={area.name}
                    label={`${area.letter} ${area.name}`}
                    title={`Wash ${area.letter} on the schematic`}
                    selected={selectedChip?.kind === "area" && selectedChip.name === area.name}
                    touchUi={touchUi}
                    onSelect={() => {
                      setSelectedChip({ kind: "area", name: area.name });
                      onHighlightChange?.({ kind: "area", name: area.name });
                    }}
                    onRemove={() => {
                      removeArea(area.name);
                      setSelectedChip(null);
                    }}
                    onHighlightChange={onHighlightChange}
                  />
                ))}
                {selectedNamedWays.map((trail) => (
                  <TrailChip
                    key={`trail-${trailSourceName(trail.name, trailAliases)}`}
                    trail={trail}
                    editing={editingTrail === trail.name}
                    draft={editingTrail === trail.name ? editingTrailName : trail.name}
                    selected={selectedChip?.kind === "trail" && selectedChip.name === trail.name}
                    touchUi={touchUi}
                    onSelect={() => {
                      setSelectedChip({ kind: "trail", name: trail.name });
                      onHighlightChange?.({ kind: "trail", name: trail.name });
                    }}
                    onEdit={() => {
                      setEditingTrail(trail.name);
                      setEditingTrailName(trail.name);
                    }}
                    onDraft={setEditingTrailName}
                    onSave={(value) => {
                      if (editingTrail !== trail.name) return;
                      renameTrail(trail.name, value);
                    }}
                    onCancel={() => setEditingTrail(null)}
                    onEditExtent={() => onEditTrailExtent?.(trail.name)}
                    onRemove={() => {
                      removeTrail(trail.name);
                      setSelectedChip(null);
                    }}
                    onHighlightChange={onHighlightChange}
                  />
                ))}
                {selectedPois.map((poi, index) => (
                  <LandmarkChip
                    key={`${poi.name}-${poi.lat}`}
                    kind="poi"
                    name={poi.name}
                    label={`${index + 1} ${poi.name}`}
                    title={
                      poi.source === "user"
                        ? `Disc ${index + 1} · placed on the schematic`
                        : `Disc ${index + 1} on the schematic`
                    }
                    selected={selectedChip?.kind === "poi" && selectedChip.name === poi.name}
                    touchUi={touchUi}
                    editing={editingLandmark === poi.name}
                    draft={editingLandmark === poi.name ? editingLandmarkName : poi.name}
                    onSelect={() => {
                      setSelectedChip({ kind: "poi", name: poi.name });
                      onHighlightChange?.({ kind: "poi", name: poi.name });
                    }}
                    onEdit={() => {
                      setEditingLandmark(poi.name);
                      setEditingLandmarkName(poi.name);
                    }}
                    onDraft={setEditingLandmarkName}
                    onSave={(value) => {
                      if (editingLandmark !== poi.name) return;
                      renameLandmark(poi.name, value);
                    }}
                    onCancel={() => setEditingLandmark(null)}
                    onRemove={() => {
                      removePoi(poi.name);
                      setEditingLandmark(null);
                      setSelectedChip(null);
                    }}
                    onHighlightChange={onHighlightChange}
                  />
                ))}
              </div>
            </PosterSection>
          )}

          {!routeOnly && <PosterSection
            title="Annotations"
            beta
            accordion={!sheetMode}
            open
            showTitle={!sheetMode}
            className={workflowPane("annotations")}
            busy={featuresRefreshing}
            hint={featuresRefreshing ? <FeatureQueryHint label="Preparing map detail…" /> : undefined}
          >
            <label className="check">
              <input
                type="checkbox"
                checked={!routeOnly}
                disabled
              />
              Annotations
            </label>
            <p className="muted">
              {routeOnly
                ? "Landmarks, named trails, and districts stay off the map."
                : "Landmarks, named trails, and districts on the map."}
            </p>
            {!routeOnly && (
              <>
                {catalog
                  .filter((item) => item.group === "landmarks")
                  .map((item) => {
                    const meters = landmarkNearValue(item.id, item.nearRouteM);
                    return (
                      <div key={item.id} className="landmark-row">
                        <label className="check">
                          <input
                            type="checkbox"
                            checked={featureIds.includes(item.id)}
                            onChange={() => toggleFeature(item.id)}
                          />
                          {item.label}
                        </label>
                        <label className="near-route">
                          <span className="sr-only">Auto-add distance for {item.label}</span>
                          <input
                            type="number"
                            min={0}
                            max={MAX_NEAR_ROUTE_M}
                            step={50}
                            value={nearDrafts[item.id] ?? meters}
                            onChange={(event) => draftLandmarkNear(item.id, event.target.value)}
                            onBlur={(event) => commitLandmarkNear(item.id, event.target.value)}
                            onKeyDown={(event) => {
                              if (event.key === "Enter") {
                                event.preventDefault();
                                commitLandmarkNear(item.id, event.currentTarget.value);
                              }
                            }}
                          />
                          m
                        </label>
                      </div>
                    );
                  })}
                <p className="muted">
                  Auto-add landmarks within this distance.
                </p>
                {!sheetMode && (
                  <div className="chip-row">
                    {selectedNamedAreas.map((area) => (
                      <LandmarkChip
                        key={`area-${area.name}`}
                        kind="area"
                        name={area.name}
                        label={`${area.letter} ${area.name}`}
                        title={`Wash ${area.letter} on the schematic`}
                        selected={selectedChip?.kind === "area" && selectedChip.name === area.name}
                        touchUi={touchUi}
                        onSelect={() => {
                          setSelectedChip({ kind: "area", name: area.name });
                          onHighlightChange?.({ kind: "area", name: area.name });
                        }}
                        onRemove={() => {
                          removeArea(area.name);
                          setSelectedChip(null);
                        }}
                        onHighlightChange={onHighlightChange}
                      />
                    ))}
                    {selectedNamedWays.map((trail) => (
                      <TrailChip
                        key={`trail-${trailSourceName(trail.name, trailAliases)}`}
                        trail={trail}
                        editing={editingTrail === trail.name}
                        draft={editingTrail === trail.name ? editingTrailName : trail.name}
                        selected={selectedChip?.kind === "trail" && selectedChip.name === trail.name}
                        touchUi={touchUi}
                        onSelect={() => {
                          setSelectedChip({ kind: "trail", name: trail.name });
                          onHighlightChange?.({ kind: "trail", name: trail.name });
                        }}
                        onEdit={() => {
                          setEditingTrail(trail.name);
                          setEditingTrailName(trail.name);
                        }}
                        onDraft={setEditingTrailName}
                        onSave={(value) => {
                          if (editingTrail !== trail.name) return;
                          renameTrail(trail.name, value);
                        }}
                        onCancel={() => setEditingTrail(null)}
                        onEditExtent={() => onEditTrailExtent?.(trail.name)}
                        onRemove={() => {
                          removeTrail(trail.name);
                          setSelectedChip(null);
                        }}
                        onHighlightChange={onHighlightChange}
                      />
                    ))}
                    {selectedPois.map((poi, index) => (
                      <LandmarkChip
                        key={`${poi.name}-${poi.lat}`}
                        kind="poi"
                        name={poi.name}
                        label={`${index + 1} ${poi.name}`}
                        title={
                          poi.source === "user"
                            ? `Disc ${index + 1} · placed on the schematic`
                            : `Disc ${index + 1} on the schematic`
                        }
                        selected={selectedChip?.kind === "poi" && selectedChip.name === poi.name}
                        touchUi={touchUi}
                        editing={editingLandmark === poi.name}
                        draft={editingLandmark === poi.name ? editingLandmarkName : poi.name}
                        onSelect={() => {
                          setSelectedChip({ kind: "poi", name: poi.name });
                          onHighlightChange?.({ kind: "poi", name: poi.name });
                        }}
                        onEdit={() => {
                          setEditingLandmark(poi.name);
                          setEditingLandmarkName(poi.name);
                        }}
                        onDraft={setEditingLandmarkName}
                        onSave={(value) => {
                          if (editingLandmark !== poi.name) return;
                          renameLandmark(poi.name, value);
                        }}
                        onCancel={() => setEditingLandmark(null)}
                        onRemove={() => {
                          removePoi(poi.name);
                          setEditingLandmark(null);
                          setSelectedChip(null);
                        }}
                        onHighlightChange={onHighlightChange}
                      />
                    ))}
                  </div>
                )}
                {(selectedPois.length > 0 || selectedNamedWays.length > 0 || selectedNamedAreas.length > 0) && (
                  <p className="muted">
                    The image uses place names; preview letters, numbers, and colors are guides only.
                  </p>
                )}
                {selectedPois.length + selectedNamedWays.length + selectedNamedAreas.length > MAX_LABELS && (
                  <p className="warn">
                    {selectedPois.length + selectedNamedWays.length + selectedNamedAreas.length} labels
                    selected. Image models often drop, merge, or misspell names past {MAX_LABELS}.
                  </p>
                )}
                <form className="poster-lookup" onSubmit={(event) => void handleLookup(event)}>
                  <input
                    className="search"
                    value={landmarkQuery}
                    onChange={(event) => setLandmarkQuery(event.target.value)}
                    placeholder="Search OSM for a landmark"
                    disabled={lookingUp}
                  />
                  <button className="text-btn" type="submit" disabled={lookingUp || !landmarkQuery.trim()}>
                    {lookingUp ? "Looking up…" : "Add"}
                  </button>
                </form>
                <p className="muted">
                  Use the map’s label tools to add places or trail stretches. Drag landmarks to move; click names to rename.
                </p>
                {landmarkHint && <p className="muted">{landmarkHint}</p>}
                {landmarkChoices?.map((poi) => (
                  <button key={`${poi.name}-${poi.lat}`} type="button" className="chip" onClick={() => addCustom(poi)}>
                    {poi.name}
                  </button>
                ))}
              </>
            )}
          </PosterSection>}

          {statsSection}

          <PosterSection
            title="Themes"
            accordion={!sheetMode}
            open
            showTitle={!sheetMode}
            className={`themes-section ${workflowPane("themes")}`}
            hint={!sheetMode ? themeExamples : undefined}
          >
            {sheetMode && themeExamples}
            {themeSelection}
            {editingCustom && (
              <textarea
                className="poster-prompt"
                rows={5}
                value={stylePrompt}
                onChange={(event) => setStylePrompt(event.target.value)}
                placeholder="Custom style prompt"
              />
            )}
            {styleIds.length > 1 && editingCustom && (
              <p className="muted">Custom uses this prompt; other themes use their presets.</p>
            )}
            {needsModel && <label className="poster-field">
              {printCount ? "Vibes for AI illustrations (optional)" : "Vibes (optional)"}
              <textarea
                rows={3}
                value={vibes}
                maxLength={500}
                disabled={busy}
                placeholder="Crisp fall day, golden leaves…"
                onChange={(event) => setVibes(event.target.value)}
              />
            </label>}
            {import.meta.env.DEV && needsModel && groundingBbox && context && modelSlots[0] && (
              <BackgroundPreview
                key={activityId}
                ready={!geographyPending && hasGeographyLayers && croppedLatLng.length >= 2}
                scene={{ bbox: groundingBbox, aspectRatio, ways: visibleWays ?? undefined,
                  layers: schematicLayers, latlng: croppedLatLng, routeBreaks: croppedRouteBreaks }}
                plan={templateRequest([], "", modelSlots[0])}
                satellite={() => ensureSatellite(false)}
              />
            )}
            {sheetMode && !styleIds.length ? <p className="muted">Select a theme to generate</p> : null}
          </PosterSection>

        </fieldset>
            <footer className="poster-footer sheet-from-half" aria-label="Generate image">
              {!sheetMode && context.warnings.length ? <p className="muted">{context.warnings.join(" · ")}</p> : null}
              <div className="poster-actions poster-plan-row">
                <button
                  className="button"
                  type="button"
                  disabled={busy || geographyIncomplete || !geographyScene || !styleIds.length || needsTrack
                    || (prints.size > 0 && !geographyScene.sceneId)
                    || (needsModel && (!title.trim() || !activeImageModelIds.length || modelSlots.length > selectionLimit))}
                  onClick={() => void handleGenerate()}
                >
                  {generating ? "Generating…" : generateImageLabel(sheetMode, generateCount)}
                </button>
                {planDisabledHint ? <p className="muted">{planDisabledHint}</p> : null}
              </div>

            </footer>
        </>
      )}
      </>}
    </aside>
  );
}
