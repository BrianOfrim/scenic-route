import { frameMeters } from "./routeScale";
import {
  AISelectionCount,
  ComposerLoading,
  generateImageLabel,
  PosterSection,
  ThemeChoiceCard,
} from "../poster/ComposerControls";
import { EndpointMarkers } from "./EndpointMarkers";
import { perspectiveStyleLabel } from "./styleLabel";
import {
  type ReactNode,
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import {
  perspectiveLayer,
  savePerspectiveCopy,
  submitPosterBatch,
  uploadPosterReferences,
  type PosterRecord,
} from "../api";

import { noteArrivedPosters } from "../gallery/arrivedPosters";
import {
  formats,
  lettering,
  presets,
  titlePosition,
  type ArtStyle,
  type Finish,
  type Perspective,
} from "./artwork";
import type { Capture, LiveCamera } from "./AlpineCamera";
import { routeField, routePixels, treatments } from "./routeInk";
import "./studio.css";

const Camera = lazy(() =>
  import("./AlpineCamera").then((m) => ({ default: m.AlpineCamera })),
);
const artStyles = Object.keys(presets) as ArtStyle[];
type Props = {
  sheetMode: boolean;
  selectionLimit: number;
  activityId: number;
  stage: HTMLElement;
  active: boolean;
  savedPoster?: PosterRecord;
  crop?: number[];
  text?: Pick<Finish, "title" | "subtitle" | "stats" | "statSettings">;
  statsSection: ReactNode;
  cropControls: ReactNode;
  markerControl: ReactNode;
  showMarkers: boolean;
  onBusy: (busy: boolean) => void;
  onDone: (poster?: PosterRecord) => void;
};
type Saved = { setup: Perspective; art: string; capture: Capture };

function Preview({
  capture,
  background,
  style,
  finish,
  onError,
}: {
  capture: Capture;
  background: string;
  style: ArtStyle;
  finish: Finish;
  onError: (message: string) => void;
}) {
  const [width, height] = formats[capture.format];
  const [mask, setMask] = useState<ImageData>();
  const line = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let active = true;
    const image = new Image();
    image.src = capture.mask;
    image
      .decode()
      .then(() => {
        if (!active) return;
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d")!;
        ctx.drawImage(image, 0, 0);
        const pixels = ctx.getImageData(0, 0, width, height);
        if (!pixels.data.some((v, i) => i % 4 === 3 && v > 0))
          onError("No route is visible. Adjust the camera before generating.");
        setMask(pixels);
      })
      .catch(() => {
        if (active) onError("Could not read the GPS layer.");
      });
    return () => {
      active = false;
    };
  }, [capture, width, height, onError]);
  const meters = frameMeters(capture.camera.span, capture.camera.center[1]);
  const field = useMemo(() => mask && routeField(mask, meters), [mask, meters]);
  const auto = useMemo(
    () => (mask ? titlePosition(mask.data, width, height) : "Top"),
    [mask, width, height],
  );
  useEffect(() => {
    if (!field || !mask || !line.current) return;
    const t = treatments[style][finish.line];
    const ink = t
      ? new ImageData(routePixels(field, t, finish.color), width, height)
      : mask;
    line.current.getContext("2d")!.putImageData(ink, 0, 0);
  }, [field, style, mask, width, height, finish.color, finish.line]);
  const svg = lettering(finish, width, height, auto);
  return (
    <div className="ps-stage">
      <img alt="Poster preview" src={background} />
      <canvas
        hidden={!finish.showRoute}
        ref={line}
        width={width}
        height={height}
      />
      <EndpointMarkers
        finish={finish}
        endpoints={capture.camera.endpoints}
        width={width}
        height={height}
      />
      {svg && (
        <img
          alt=""
          src={"data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg)}
        />
      )}
    </div>
  );
}

export default function PerspectiveStudio(props: Props) {
  const { activityId, stage, active, savedPoster, onDone, onBusy } = props;
  const posterId = savedPoster?.posterId;
  const body = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  // Keep the sliders responsive without rebuilding terrain at every GPS point.
  const [start, end] = props.crop ?? [];
  const [crop, setCrop] = useState(props.crop);
  const cropping = start !== crop?.[0] || end !== crop?.[1];
  useEffect(() => {
    if (!cropping) return;
    const timer = window.setTimeout(() => {
      setReady(false);
      setCrop(start === undefined ? undefined : [start, end]);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [start, end, cropping]);
  const [saved, setSaved] = useState<Saved>();
  const live = useRef<LiveCamera>(null);
  const capture = saved?.capture;
  const [adjusting, setAdjusting] = useState(!posterId);
  const camera = adjusting || !!crop;
  const [original, setOriginal] = useState(false);
  const [styles, setStyles] = useState<ArtStyle[]>(["Ghibli"]);
  const [design, setFinish] = useState<Finish>({
    title: "",
    subtitle: "",
    stats: "",
    line: 0,
    showRoute: true,
    placement: "Auto",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [maskError, setMaskError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const pending = useRef<
    | { key: string; payload: Parameters<typeof submitPosterBatch>[0] }
    | undefined
  >(undefined);
  const existingStyle = !camera ? saved?.setup.style : undefined;
  const selected = styles.filter((s) => s !== existingStyle);
  const count = selected.length;
  const edit = saved && !!existingStyle && count === 0;
  const style = selected[0] ?? existingStyle ?? "Ghibli";
  const cannotSubmit =
    cropping ||
    (camera && !ready) ||
    (!edit && !count) ||
    count > props.selectionLimit;
  const showControls = camera || !!capture;
  const finish = { ...design, ...props.text, showMarkers: props.showMarkers };
  const posterFinish = edit ? finish : { ...finish, line: 0, color: undefined };
  const update = (fields: Partial<Finish>) =>
    setFinish((prev) => ({ ...prev, ...fields }));

  useEffect(() => {
    if (!posterId) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function load(id: string) {
      const setup = savedPoster?.perspective;
      if (!setup) throw new Error("This image has no saved perspective setup.");
      const [reference, mask, art] = await Promise.all(
        [1, 2, 3].map((i) => perspectiveLayer(id, i, signal)),
      );
      signal.throwIfAborted();
      const capture = {
        reference,
        mask,
        format: setup.format,
        camera: setup.camera,
      };
      setSaved({ setup, capture, art });
      setStyles([setup.style]);
      setFinish(setup.finish);
    }
    load(posterId).catch((e) => {
      if (!signal.aborted) setError(e.message);
    });
    return () => controller.abort();
  }, [posterId, savedPoster, attempt]);

  async function submit() {
    if (busy || maskError || cannotSubmit) return;
    setError("");
    setBusy(true);
    onBusy(true);
    try {
      if (edit && posterId) {
        const copy = await savePerspectiveCopy(posterId, finish);
        noteArrivedPosters([copy]);
        onDone(copy);
        return;
      }
      // Freeze once per submission so every selected style shares the exact view.
      const capture = camera ? live.current?.capture() : saved?.capture;
      if (!capture) throw new Error("The camera is not ready.");
      if (camera && !crop && saved && selected.includes(saved.setup.style)) {
        const previous = saved.capture;
        const sameView =
          previous.format === capture.format &&
          previous.camera.visibility === capture.camera.visibility &&
          previous.camera.height === capture.camera.height &&
          previous.camera.revision === capture.camera.revision &&
          (["target", "position"] as const).every((key) =>
            previous.camera[key].every(
              (v, i) => Math.abs(v - capture.camera[key][i]) < 1e-8,
            ),
          );
        if (sameView) {
          setAdjusting(false);
          setError(
            "This view is already saved. Choose another theme or save your edits as a copy.",
          );
          return;
        }
      }
      const view: Omit<Perspective, "style"> = {
        version: 1,
        finish: posterFinish,
        camera: capture.camera,
        format: capture.format,
      };
      const key = JSON.stringify([view, selected]);
      if (pending.current?.key !== key) {
        const { referenceBatchId } = await uploadPosterReferences([
          capture.reference,
          capture.mask,
        ]);
        const plan = {
          referenceBatchId,
          activity: {},
          title: finish.title,
          subtitle: finish.subtitle,
          stats: [],
          aspectRatio: capture.format,
          geography: [],
          pois: [],
          routeMarkers: { enabled: false, mode: "start-finish" },
          grounding: [
            { index: 1, role: "Alpine", legend: "Aerial terrain" },
            { index: 2, role: "GPS", legend: "Private overlay" },
          ],
        };
        pending.current = {
          key,
          payload: {
            submissionId: crypto.randomUUID(),
            jobs: selected.map((style) => ({
              plan: {
                ...plan,
                style: {
                  id: "perspective",
                  label: perspectiveStyleLabel(style),
                  prompt: presets[style],
                },
              },
              generate: {
                referenceBatchId,
                activityId,
                styleId: "perspective",
                variants: 1,
                perspective: { ...view, style },
              },
            })),
          },
        };
      }
      await submitPosterBatch(pending.current.payload);
      pending.current = undefined;
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save this image.");
      body.current?.scrollTo(0, 0);
    } finally {
      setBusy(false);
      onBusy(false);
    }
  }
  return (
    <div className="ps" hidden={!active}>
      <div className="poster-body ps-body" ref={body}>
        {!camera && (
          <div className="panel-block eyebrow">
            {edit ? "Edit setup" : "Image design"}
          </div>
        )}
        {error && <p role="alert">{error}</p>}
        {props.cropControls && (
          <fieldset className="poster-editor-fieldset" disabled={busy}>
            <PosterSection title="Crop track" accordion open>
              {props.cropControls}
              {finish.showRoute &&
                (camera || capture?.camera.endpoints) &&
                props.markerControl}
              {saved && (
                <small>Changing the crop requires a new generation.</small>
              )}
            </PosterSection>
          </fieldset>
        )}
        {camera && (crop || capture) ? (
          <>
            {saved && !crop && (
              <button
                className="text-btn"
                disabled={busy}
                onClick={() => {
                  setAdjusting(false);
                  setError("");
                }}
              >
                Back to saved image
              </button>
            )}
            <Suspense
              fallback={
                <div className="panel-block">
                  <ComposerLoading>Loading camera…</ComposerLoading>
                </div>
              }
            >
              <Camera
                ref={live}
                stage={stage}
                activityId={activityId}
                crop={crop ?? capture!.camera.crop}
                initial={capture}
                style={style}
                finish={posterFinish}
                onReady={setReady}
                busy={busy}
              />
            </Suspense>
          </>
        ) : capture ? (
          <div className="panel-block ps-preview">
            {createPortal(
              <Preview
                capture={capture}
                style={style}
                finish={posterFinish}
                background={edit && !original ? saved.art : capture.reference}
                onError={setMaskError}
              />,
              stage,
            )}
            <div className="ps-choices">
              <button
                disabled={busy}
                onClick={() => {
                  setError("");
                  setMaskError("");
                  setOriginal(false);
                  if (!selected.length && saved) setStyles([saved.setup.style]);
                  setAdjusting(true);
                }}
              >
                Adjust camera
              </button>
              {edit && (
                <button onClick={() => setOriginal(!original)}>
                  {original ? "Show artwork" : "Compare Alpine"}
                </button>
              )}
              {saved && !edit && (
                <button
                  disabled={busy}
                  onClick={() => {
                    setStyles([saved.setup.style]);
                    setFinish(saved.setup.finish);
                    setMaskError("");
                    setOriginal(false);
                  }}
                >
                  Restore saved view
                </button>
              )}
            </div>
            {edit && !original && <small>Preview of your saved artwork</small>}
            {maskError && <p role="alert">{maskError}</p>}
          </div>
        ) : error ? (
          <button
            onClick={() => {
              setError("");
              setAttempt(attempt + 1);
            }}
          >
            Retry
          </button>
        ) : (
          <div className="panel-block">
            <ComposerLoading>Loading saved artwork…</ComposerLoading>
          </div>
        )}
        {showControls && (
          <fieldset className="poster-editor-fieldset" disabled={busy}>
            <PosterSection
              title="Themes"
              className="themes-section"
              accordion={!props.sheetMode}
              open
            >
              <div className="theme-selection-groups">
                {existingStyle && (
                  <p className="muted">
                    {perspectiveStyleLabel(existingStyle)} is already saved.
                    Choose another theme to generate a new image.
                  </p>
                )}
                <div className="theme-sections">
                  <section>
                    <h3>AI illustrations</h3>
                    <p className="muted">
                      Each selected theme creates one illustration and counts
                      toward your monthly limit.
                    </p>
                    {count > 0 && (
                      <AISelectionCount
                        count={count}
                        limit={props.selectionLimit}
                      />
                    )}
                    <div className="theme-card-grid">
                      {artStyles
                        .filter((s) => s !== existingStyle)
                        .map((s) => {
                          const checked = selected.includes(s);
                          return (
                            <ThemeChoiceCard
                              key={s}
                              label={perspectiveStyleLabel(s)}
                              selected={checked}
                              disabled={
                                !checked && count >= props.selectionLimit
                              }
                              onToggle={() => {
                                setStyles(
                                  checked
                                    ? selected.filter((value) => value !== s)
                                    : [...selected, s],
                                );
                                setOriginal(false);
                              }}
                            />
                          );
                        })}
                    </div>
                    {count >= props.selectionLimit &&
                      props.selectionLimit < artStyles.length && (
                        <p className="muted">
                          Choose up to {props.selectionLimit} themes at a time.
                        </p>
                      )}
                    {count > 1 && finish.showRoute && (
                      <p className="muted">
                        Previewing the {perspectiveStyleLabel(style)} route
                        colour. Each theme has its own default colour.
                      </p>
                    )}
                  </section>
                </div>
              </div>
            </PosterSection>
            <div className="panel-block">
              <div className="ps-controls">
                <label className="ps-check">
                  <input
                    type="checkbox"
                    checked={finish.showRoute}
                    onChange={(e) => update({ showRoute: e.target.checked })}
                  />
                  Show GPS route
                </label>
                {!props.cropControls &&
                  finish.showRoute &&
                  capture?.camera.endpoints &&
                  props.markerControl}
                {finish.showRoute && !edit && (
                  <small>
                    Choose a route colour after generation in Gallery → Edit
                    setup.
                  </small>
                )}
                {finish.showRoute && edit && !original && (
                  <div className="ps-choices">
                    {[
                      ...treatments[style],
                      {
                        name: "Yellow",
                        color: "#ffec36",
                        edge: "#291600",
                        description: "Original Alpine line",
                      },
                    ].map((t, i) => (
                      <button
                        title={t.description}
                        key={t.name}
                        aria-pressed={finish.line === i && !finish.color}
                        onClick={() => update({ line: i, color: undefined })}
                      >
                        <i
                          style={{ background: t.color, borderColor: t.edge }}
                        />
                        {t.name}
                      </button>
                    ))}
                    <label className="ps-check">
                      <input
                        type="color"
                        aria-label="Custom route colour"
                        value={
                          finish.color ??
                          treatments[style][finish.line]?.color ??
                          "#ffec36"
                        }
                        onChange={(e) =>
                          update({
                            line: finish.line === 3 ? 0 : finish.line,
                            color: e.target.value,
                          })
                        }
                      />
                      Custom
                    </label>
                  </div>
                )}
                <label>
                  Text placement
                  <select
                    value={finish.placement}
                    onChange={(e) =>
                      update({
                        placement: e.target.value as Finish["placement"],
                      })
                    }
                  >
                    {["Auto", "Top", "Bottom", "Hidden"].map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
          </fieldset>
        )}
        {showControls && finish.placement !== "Hidden" && (
          <fieldset className="poster-editor-fieldset ps-text" disabled={busy}>
            {props.statsSection ??
              (["title", "subtitle", "stats"] as const).map((k) => (
                <label key={k}>
                  {k === "title"
                    ? "Title"
                    : k === "subtitle"
                      ? "Subtitle"
                      : "Stats"}
                  <input
                    value={finish[k]}
                    maxLength={k === "stats" ? 800 : 400}
                    onChange={(e) => update({ [k]: e.target.value })}
                  />
                </label>
              ))}
          </fieldset>
        )}
      </div>
      {showControls && (
        <footer
          className="poster-footer sheet-from-half"
          aria-label={edit ? "Save a copy" : "Generate image"}
        >
          <div className="poster-actions poster-plan-row">
            <button
              type="button"
              disabled={busy || (!camera && !!maskError) || cannotSubmit}
              className="button"
              onClick={submit}
            >
              {edit
                ? busy
                  ? "Saving…"
                  : "Save a copy"
                : busy
                  ? "Generating…"
                  : generateImageLabel(props.sheetMode, count)}
            </button>
            {edit ? (
              <p className="muted">
                Saving a copy keeps your original and uses no generation
                allowance.
              </p>
            ) : (
              !count && (
                <p className="muted">Select a theme before generating.</p>
              )
            )}
          </div>
        </footer>
      )}
    </div>
  );
}
