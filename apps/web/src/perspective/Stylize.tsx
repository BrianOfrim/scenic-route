import { routePixels, routeField, treatments } from "./routeInk";
import { useMemo, useRef, useState } from "react";
import { AuthRequiredError, stylizePerspective } from "../api";
import type { createScene } from "./scene";

import { perspectiveStyleLabel } from "./styleLabel";
import { presets } from "./artwork";

type Scene = ReturnType<typeof createScene>;
type Capture = ReturnType<Scene["captureArtwork"]>;

// Fit arbitrary viewer sizes inside the model frame, then remove the margins
// with the same transform before compositing the original route.
async function paint(terrain: HTMLCanvasElement, direction: string) {
  const { width, height } = terrain;
  const aspect = width / height;
  const ratio = aspect > 1.22 ? "3:2" : aspect < 0.82 ? "2:3" : "1:1";
  const reference = document.createElement("canvas");
  reference.width = ratio === "2:3" ? 1024 : 1536;
  reference.height = ratio === "3:2" ? 1024 : 1536;
  const scale = Math.min(reference.width / width, reference.height / height);
  const x = (reference.width - width * scale) / 2;
  const y = (reference.height - height * scale) / 2;
  const ctx = reference.getContext("2d")!;
  ctx.fillStyle = "#faf9f5";
  ctx.fillRect(0, 0, reference.width, reference.height);
  ctx.drawImage(terrain, x, y, width * scale, height * scale);
  const result = await stylizePerspective(
    reference.toDataURL("image/jpeg", 0.95),
    ratio,
    direction,
  );
  const image = new Image();
  image.src = result.image;
  await image.decode();
  const art = document.createElement("canvas");
  art.width = width;
  art.height = height;
  const sx = image.width / reference.width;
  const sy = image.height / reference.height;
  art
    .getContext("2d")!
    .drawImage(
      image,
      x * sx,
      y * sy,
      width * scale * sx,
      height * scale * sy,
      0,
      0,
      width,
      height,
    );
  return { url: art.toDataURL(), model: result.model };
}

export function Stylize({
  scene,
  title,
  disabled,
}: {
  scene: Scene;
  title: string;
  disabled: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [capture, setCapture] = useState<Capture>();
  const terrainUrl = useMemo(() => capture?.terrain.toDataURL(), [capture]);

  const [preset, setPreset] = useState<keyof typeof presets>("Ghibli");
  const [direction, setDirection] = useState(presets[preset]);
  const [result, setResult] = useState<Awaited<ReturnType<typeof paint>>>();
  const [original, setOriginal] = useState(true);
  const [route, setRoute] = useState(true);
  const [choice, setChoice] = useState(0);
  const [custom, setCustom] = useState<string>();
  const options = treatments[preset];
  const selected = options[choice];
  const field = useMemo(() => {
    if (!capture) return;
    const { route: layer } = capture;
    return routeField(
      layer.getContext("2d")!.getImageData(0, 0, layer.width, layer.height),
      capture.meters,
    );
  }, [capture]);
  const overlay = useMemo(() => {
    if (!route || !capture || !field) return;
    if (!selected) return capture.route;
    const canvas = document.createElement("canvas");
    canvas.width = field.width;
    canvas.height = field.height;
    canvas
      .getContext("2d")!
      .putImageData(
        new ImageData(
          routePixels(field, selected, custom),
          field.width,
          field.height,
        ),
        0,
        0,
      );
    return canvas;
  }, [capture, field, route, selected, custom]);
  const routeUrl = useMemo(() => overlay?.toDataURL(), [overlay]);

  function chooseLine(index: number) {
    setChoice(index);
    setCustom(undefined);
  }

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const displayed = useRef<HTMLImageElement>(null);

  function open() {
    setError("");
    dialog.current!.showModal();
    if (capture) return;
    try {
      setCapture(scene.captureArtwork());
    } catch {
      setError("Couldn’t capture this camera view.");
    }
  }

  async function generate() {
    if (!capture || busy) return;
    setBusy(true);
    setError("");
    try {
      setResult(await paint(capture.terrain, direction));
      setOriginal(false);
    } catch (cause) {
      setError(
        cause instanceof AuthRequiredError
          ? "Sign in to Scenic Route in another tab, then try again."
          : cause instanceof Error
            ? cause.message
            : "Image generation failed.",
      );
    } finally {
      setBusy(false);
    }
  }

  function save() {
    if (!capture || !displayed.current) return;
    const { width, height } = capture.terrain;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(displayed.current, 0, 0);
    if (overlay) ctx.drawImage(overlay, 0, 0);
    const link = document.createElement("a");
    link.href = canvas.toDataURL();
    link.download = title + " - stylized.png";
    link.click();
  }

  return (
    <>
      <button className="pl-find" disabled={disabled} onClick={open}>
        Stylize view
      </button>
      <dialog
        className="pl-sheet pl-art"
        ref={dialog}
        aria-label="Stylize view"
        onCancel={(event) => {
          if (busy) event.preventDefault();
        }}
        onClose={() => {
          setCapture(undefined);
          setResult(undefined);
          setOriginal(true);
        }}
      >
        <div className="pl-sheet-head">
          <h2>Stylize view</h2>
          <button
            disabled={busy}
            aria-label="Close stylization"
            onClick={() => dialog.current?.close()}
          >
            ×
          </button>
        </div>
        {capture && (
          <div className="pl-art-body">
            <div>
              <div className="pl-art-view">
                <img
                  ref={displayed}
                  alt={original ? "Alpine reference" : "Stylized camera view"}
                  src={original || !result ? terrainUrl : result.url}
                />
                {route && <img alt="" src={routeUrl} />}
              </div>
              <div className="pl-art-options">
                {result && (
                  <div className="pl-switch">
                    <button
                      aria-pressed={original}
                      onClick={() => setOriginal(true)}
                    >
                      Alpine reference
                    </button>
                    <button
                      aria-pressed={!original}
                      onClick={() => setOriginal(false)}
                    >
                      Stylized
                    </button>
                  </div>
                )}
                <label>
                  <input
                    type="checkbox"
                    checked={route}
                    onChange={(e) => setRoute(e.target.checked)}
                  />{" "}
                  Show route
                </label>
              </div>
              {route && (
                <fieldset className="pl-ink">
                  <legend>Route colour</legend>
                  {options.map((t, i) => (
                    <button
                      key={t.name}
                      title={t.description}
                      aria-pressed={choice === i && !custom}
                      onClick={() => chooseLine(i)}
                    >
                      <span
                        style={{ background: t.color, borderColor: t.edge }}
                      />
                      {t.name}
                    </button>
                  ))}
                  <button
                    aria-pressed={!selected}
                    onClick={() => chooseLine(-1)}
                  >
                    <span
                      style={{ background: "#ffec36", borderColor: "#291600" }}
                    />
                    Yellow
                  </button>
                  <label className={custom ? "custom" : undefined}>
                    <input
                      type="color"
                      aria-label="Custom route colour"
                      value={custom ?? selected?.color ?? "#ffec36"}
                      onChange={(e) => {
                        if (!selected) setChoice(0);
                        setCustom(e.target.value);
                      }}
                    />
                    Custom
                  </label>
                </fieldset>
              )}
            </div>
            <div className="pl-art-controls">
              <label htmlFor="pl-art-style">Style</label>
              <select
                disabled={busy}
                id="pl-art-style"
                value={preset}
                onChange={(event) => {
                  const next = event.target.value as keyof typeof presets;
                  setPreset(next);
                  chooseLine(0);
                  setDirection(presets[next]);
                }}
              >
                {Object.keys(presets).map((name) => (
                  <option key={name} value={name}>{perspectiveStyleLabel(name)}</option>
                ))}
              </select>
              <label htmlFor="pl-direction">Art direction</label>
              <textarea
                disabled={busy}
                id="pl-direction"
                maxLength={800}
                value={direction}
                onChange={(e) => setDirection(e.target.value)}
              />
              <small>
                OpenRouter uses the Alpine aerial view from this camera. The GPS
                route is added locally.
              </small>
              <button
                className="pl-find"
                disabled={busy || !direction.trim()}
                onClick={generate}
              >
                {busy
                  ? "Generating…"
                  : result
                    ? "Generate again"
                    : "Generate image"}
              </button>
              {result && (
                <>
                  <small>{result.model}</small>
                  <button
                    className="pl-find"
                    disabled={original || busy}
                    onClick={save}
                  >
                    Download PNG
                  </button>
                </>
              )}
            </div>
          </div>
        )}
        {error && (
          <p role="alert">
            {error}{" "}
            <a href="/" target="_blank" rel="noreferrer">
              Open Scenic Route
            </a>
          </p>
        )}
      </dialog>
    </>
  );
}
