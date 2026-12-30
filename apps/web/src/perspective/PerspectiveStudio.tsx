import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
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
import type { Capture } from "./AlpineCamera";
import { routeField, routePixels, treatments } from "./routeInk";
import "./studio.css";

const Camera = lazy(() =>
  import("./AlpineCamera").then((m) => ({ default: m.AlpineCamera })),
);
type Props = {
  activityId: number;
  stage: HTMLElement;
  active: boolean;
  savedPoster?: PosterRecord;
  crop?: number[];
  title?: string;
  subtitle?: string;
  stats?: string;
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
  const field = useMemo(() => mask && routeField(mask), [mask]);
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
  const [crop] = useState(props.crop);
  const [saved, setSaved] = useState<Saved>();
  const [capture, setCapture] = useState<Capture>();
  const [camera, setCamera] = useState(!posterId);
  const [original, setOriginal] = useState(false);
  const [style, setStyle] = useState<ArtStyle>("Ghibli");
  const [finish, setFinish] = useState<Finish>({
    title: props.title?.slice(0, 100) ?? "",
    subtitle: props.subtitle?.slice(0, 100) ?? "",
    stats: props.stats?.slice(0, 160) ?? "",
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
  const edit =
    saved && capture === saved.capture && style === saved.setup.style;
  const update = (fields: Partial<Finish>) =>
    setFinish((prev) => ({ ...prev, ...fields }));

  useEffect(() => {
    if (!posterId) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function load(id: string) {
      const setup = savedPoster?.perspective;
      if (!setup)
        throw new Error("This poster has no saved perspective setup.");
      const [reference, mask, art] = await Promise.all(
        [1, 2, 3].map((i) => perspectiveLayer(id, i, signal)),
      );
      signal.throwIfAborted();
      const capture = {
        reference,
        mask,
        format: setup.format,
        camera: setup.camera,
        warning: "",
      };
      setSaved({ setup, capture, art });
      setCapture(capture);
      setStyle(setup.style);
      setFinish(setup.finish);
    }
    load(posterId).catch((e) => {
      if (!signal.aborted) setError(e.message);
    });
    return () => controller.abort();
  }, [posterId, savedPoster, attempt]);

  async function submit() {
    if (!capture || busy || maskError) return;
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
      const perspective: Perspective = {
        version: 1,
        style,
        finish,
        camera: capture.camera,
        format: capture.format,
      };
      const key = JSON.stringify(perspective);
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
          style: { id: "perspective", label: style, prompt: presets[style] },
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
            jobs: [
              {
                plan,
                generate: {
                  referenceBatchId,
                  activityId,
                  styleId: "perspective",
                  variants: 1,
                  perspective,
                },
              },
            ],
          },
        };
      }
      await submitPosterBatch(pending.current.payload);
      pending.current = undefined;
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save this poster.");
      body.current?.scrollTo(0, 0);
    } finally {
      setBusy(false);
      onBusy(false);
    }
  }
  if (camera && (crop || capture))
    return (
      <div className="ps" hidden={!active}>
        <Suspense fallback={<p>Loading camera…</p>}>
          <Camera
            stage={stage}
            activityId={activityId}
            crop={crop ?? capture!.camera.crop}
            initial={capture}
            onBack={capture ? () => setCamera(false) : undefined}
            onCapture={(c) => {
              pending.current = undefined;
              setMaskError("");
              // Reconfirming a saved pose should never require a new generation.
              const previous = saved?.capture;
              const sameView =
                previous &&
                previous.format === c.format &&
                previous.camera.visibility === c.camera.visibility &&
                previous.camera.height === c.camera.height &&
                previous.camera.revision === c.camera.revision &&
                (["target", "position"] as const).every((key) =>
                  previous.camera[key].every(
                    (v, i) => Math.abs(v - c.camera[key][i]) < 1e-8,
                  ),
                );
              setCapture(sameView ? previous : c);
              setCamera(false);
              setOriginal(false);
            }}
          />
        </Suspense>
      </div>
    );
  return (
    <div className="ps" hidden={!active}>
      <div className="poster-body ps-body" ref={body}>
        <div className="eyebrow">{edit ? "Edit poster" : "Poster design"}</div>
        {error && <p role="alert">{error}</p>}
        {capture ? (
          <div className="ps-preview">
            {createPortal(
              <Preview
                capture={capture}
                style={style}
                finish={finish}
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
                  setCamera(true);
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
                    setStyle(saved.setup.style);
                    setCapture(saved.capture);
                    setFinish(saved.setup.finish);
                    setMaskError("");
                    setOriginal(false);
                  }}
                >
                  Restore saved view
                </button>
              )}
            </div>
            <small>
              {edit && !original
                ? "Preview of your saved artwork"
                : "OpenRouter receives this aerial view and your style choice. The terrain may reveal your location. GPS and text are added separately."}
            </small>
            {capture.warning && <p role="alert">{capture.warning}</p>}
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
          <p>Loading saved artwork…</p>
        )}
        {capture && (
          <fieldset className="ps-controls" disabled={busy}>
            <label>
              Art style
              <select
                value={style}
                onChange={(e) => {
                  setStyle(e.target.value as ArtStyle);
                  update({ line: 0, color: undefined });
                  setOriginal(false);
                }}
              >
                {Object.keys(presets).map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <label className="ps-check">
              <input
                type="checkbox"
                checked={finish.showRoute}
                onChange={(e) => update({ showRoute: e.target.checked })}
              />
              Show GPS route
            </label>
            {finish.showRoute && (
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
                    <i style={{ background: t.color, borderColor: t.edge }} />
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
                  update({ placement: e.target.value as Finish["placement"] })
                }
              >
                {["Auto", "Top", "Bottom", "Hidden"].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            {finish.placement !== "Hidden" &&
              (["title", "subtitle", "stats"] as const).map((k) => (
                <label key={k}>
                  {k === "title"
                    ? "Title"
                    : k === "subtitle"
                      ? "Subtitle"
                      : "Stats"}
                  <input
                    value={finish[k]}
                    maxLength={k === "stats" ? 160 : 100}
                    onChange={(e) => update({ [k]: e.target.value })}
                  />
                </label>
              ))}
            <small>
              {edit
                ? "Saving a copy keeps your original and uses no generation allowance."
                : "Generating this design uses one poster from your monthly allowance."}
            </small>
          </fieldset>
        )}
      </div>
      {capture && (
        <footer className="poster-footer sheet-from-half">
          <button
            disabled={busy || !!maskError}
            className="button ps-primary"
            onClick={submit}
          >
            {busy
              ? "Saving…"
              : edit
                ? "Save a copy"
                : "Generate poster"}
          </button>
        </footer>
      )}
    </div>
  );
}
