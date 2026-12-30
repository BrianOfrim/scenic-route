import { useEffect, useRef, useState } from "react";
import type { createScene, Settings } from "./scene";
import type { Shot } from "./scout";
import { Stylize } from "./Stylize";

type Scene = ReturnType<typeof createScene>;
type Preview = { shot: Shot; url: string };

export function CameraTools({
  scene,
  settings,
  title,
  credits,
}: {
  scene: Scene;
  settings: Settings;
  title: string;
  credits: () => string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [landscape, setLandscape] = useState(scene.hasLandscape);
  function presentation(enabled: boolean) {
    setLandscape(enabled && scene.hasLandscape);
    scene.setLandscape(enabled);
  }
  const [aspect, setAspect] = useState(scene.frameAspect);
  const [edge, setEdge] = useState(3840);
  const [previews, setPreviews] = useState<Preview[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = useRef(0);
  const previewAspect = useRef(0);
  useEffect(() => {
    run.current++;
    setBusy(false);
    setPreviews([]);
    setError("");
    return () => {
      run.current++;
    };
  }, [settings, aspect, scene]);

  async function find() {
    dialog.current!.showModal();
    setError("");
    if (previews.length === 6 && previewAspect.current === scene.aspect) return;
    previewAspect.current = scene.aspect;
    const token = ++run.current;
    setPreviews([]);
    setBusy(true);
    try {
      await new Promise(requestAnimationFrame);
      if (token !== run.current) return;
      const shots = scene.scout();
      for (const shot of shots) {
        await new Promise(requestAnimationFrame);
        if (token !== run.current) return;
        if (previewAspect.current !== scene.aspect) throw new Error();
        const url = scene.snapshot(540, shot).toDataURL("image/jpeg", 0.92);
        setPreviews((prev) => [...prev, { shot, url }]);
      }
    } catch {
      setError("Couldn’t render the camera previews. Try again.");
    } finally {
      if (token === run.current) setBusy(false);
    }
  }

  async function save() {
    setBusy(true);
    setError("");
    const token = ++run.current;
    try {
      await new Promise(requestAnimationFrame);
      if (token !== run.current) return;
      const image = scene.snapshot(edge, undefined, credits());
      const blob = await new Promise<Blob | null>((resolve) =>
        image.toBlob(resolve, "image/png"),
      );
      if (!blob) throw new Error();
      if (token !== run.current) return;
      const link = document.createElement("a");
      link.download =
        title.toLowerCase().replace(/\s+/g, "-") +
        "-" +
        image.width +
        "x" +
        image.height +
        ".png";
      link.href = URL.createObjectURL(blob);
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    } catch {
      setError("Couldn’t export this size. Try a smaller image.");
    } finally {
      if (token === run.current) setBusy(false);
    }
  }

  return (
    <section className="pl-camera">
      <h2 className="pl-label">Presentation</h2>
      <div className="pl-switch">
        <button
          disabled={!scene.hasLandscape}
          aria-pressed={landscape}
          onClick={() => presentation(true)}
        >
          Landscape
        </button>
        <button aria-pressed={!landscape} onClick={() => presentation(false)}>
          Miniature
        </button>
      </div>
      {!scene.hasLandscape && (
        <p role="status">
          Surrounding terrain unavailable. Showing the original model.
        </p>
      )}
      <h2 className="pl-label">Camera & export</h2>
      <select
        aria-label="Frame aspect ratio"
        value={aspect}
        disabled={busy}
        onChange={(e) => {
          const next = Number(e.target.value);
          setAspect(next);
          scene.setAspect(next);
        }}
      >
        <option value={0}>Fit viewer</option>
        <option value={1.5}>Landscape · 3 × 2</option>
        <option value={2 / 3}>Portrait · 2 × 3</option>
        <option value={1}>Square · 1 × 1</option>
      </select>
      <button className="pl-find" disabled={busy} onClick={find}>
        Find best angles
      </button>
      <div className="pl-save">
        <select
          aria-label="Longest edge in pixels"
          value={edge}
          disabled={busy}
          onChange={(e) => setEdge(Number(e.target.value))}
        >
          {[1920, 3840, 5400].map((size) => (
            <option key={size} value={size}>
              {size} px
            </option>
          ))}
        </select>
        <button disabled={busy} onClick={save}>
          {busy && !dialog.current?.open ? "Rendering…" : "Export PNG"}
        </button>
      </div>
      <Stylize scene={scene} title={title} disabled={busy} />
      {error && <p role="alert">{error}</p>}
      <dialog
        className="pl-sheet"
        ref={dialog}
        aria-label="Camera angles"
        onClose={() => {
          run.current++;
          setBusy(false);
        }}
      >
        <div className="pl-sheet-head">
          <h2>Camera angles</h2>
          <button
            onClick={() => dialog.current?.close()}
            aria-label="Close previews"
          >
            ×
          </button>
        </div>
        <p role="status">
          {error ||
            (busy
              ? `Scouting ${title} · ${previews.length} of 6 previews`
              : "Choose a view to fine-tune. Visibility estimates how much of the route the terrain leaves in sight.")}
        </p>
        <div className="pl-grid">
          {previews.map(({ shot, url }) => (
            <button
              key={shot.name}
              onClick={() => {
                if (previewAspect.current !== scene.aspect) {
                  setPreviews([]);
                  setError(
                    "The frame changed. Close this sheet and find angles again.",
                  );
                  return;
                }
                run.current++;
                dialog.current?.close();
                presentation(shot.name !== "Miniature");
                scene.fly(shot);
              }}
            >
              <img src={url} alt="" />
              <strong>{shot.name}</strong>
              <span>{Math.round(shot.visible * 100)}% visible</span>
              <small>
                {shot.tilt}° tilt · {shot.bearing}° heading
              </small>
            </button>
          ))}
        </div>
      </dialog>
    </section>
  );
}
