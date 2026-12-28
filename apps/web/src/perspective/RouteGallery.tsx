import { useEffect, useRef, useState } from "react";
import { WebGLRenderer } from "three";
import { createScene, styles, type Settings } from "./scene";
import { loadLandscape, routes, type Route } from "./routes";
import { defaults } from "./nature";
import type { Shot } from "./scout";

type Preview = {
  url: string;
  shot: Shot;
  name: string;
  km: string;
  width: number;
  seconds: string;
  warning: string;
};

type Results = Map<string, Preview | "failed">;
const cache = new Map<Settings["style"], Results>();

async function renderPreview(
  track: Route,
  settings: Settings,
  host: HTMLDivElement,
  renderer: WebGLRenderer,
  signal: AbortSignal,
): Promise<Preview> {
  const start = performance.now();
  const { frame, heights, image, parkMap, regions, name, km } =
    await loadLandscape(track, signal);
  const scene = createScene(
    host,
    frame,
    heights,
    image,
    () => {},
    parkMap,
    regions,
    renderer,
  );
  try {
    scene.setAspect(1.5);
    scene.apply(settings);
    const shots = scene.scout();
    const shot = shots.find((s) => s.name === "Hero") ?? shots[0];
    if (!shot) throw new Error("No camera angle");
    const url = scene.snapshot(720, shot).toDataURL("image/jpeg", 0.9);
    return {
      url,
      shot,
      name,
      km,
      width: frame.meters / 1000,
      seconds: ((performance.now() - start) / 1000).toFixed(1),
      warning: !regions
        ? "Surroundings unavailable"
        : frame.meters <= 10000 && !parkMap
          ? "Map features unavailable"
          : "",
    };
  } finally {
    scene.dispose();
  }
}

export function RouteGallery({
  settings,
  onClose,
  onSelect,
}: {
  settings: Settings;
  onClose: () => void;
  onSelect: (route: number, style: Settings["style"], shot: Shot) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState(settings.style);
  const [paused, setPaused] = useState(false);
  const [active, setActive] = useState("");
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [results, setResults] = useState<Results>(
    () => cache.get(style) ?? new Map(),
  );
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    dialog.current!.showModal();
  }, []);

  useEffect(() => {
    if (paused) return;
    const controller = new AbortController();
    const { signal } = controller;
    const entries = cache.get(style) ?? new Map<string, Preview | "failed">();
    cache.set(style, entries);
    const pending = routes.filter((r) => !entries.has(r.id));
    if (!pending.length) return;
    const options = {
      ...settings,
      layers: defaults,
      style,
      height: 1,
      osm: false,
      mode: "Ghosted" as const,
    };
    async function run() {
      const renderer = new WebGLRenderer({ alpha: true, antialias: true });
      try {
        for (const track of pending) {
          if (signal.aborted) return;
          setActive(track.id);
          try {
            const preview = await renderPreview(
              track,
              options,
              host.current!,
              renderer,
              signal,
            );
            entries.set(track.id, preview);
          } catch (cause) {
            if (signal.aborted) return;
            console.warn("Preview failed", track.id, cause);
            entries.set(track.id, "failed");
          }
          setResults(new Map(entries));
          await new Promise(requestAnimationFrame);
        }
      } finally {
        renderer.dispose();
        renderer.forceContextLoss();
      }
    }
    run().catch(() => {
      if (!signal.aborted) {
        setError("Couldn’t start the renderer. Check WebGL support.");
        setPaused(true);
      }
    });
    return () => controller.abort();
  }, [paused, style, retry, settings]);

  const failures = [...results.values()].filter((r) => r === "failed").length;
  const complete = results.size === routes.length;
  return (
    <dialog
      className="pl-sheet pl-gallery"
      ref={dialog}
      onClose={onClose}
      aria-label="Route testing gallery"
    >
      <div className="pl-gallery-top">
        <div className="pl-sheet-head">
          <h2>Route testing gallery</h2>
          <button
            aria-label="Close gallery"
            onClick={() => dialog.current?.close()}
          >
            ×
          </button>
        </div>
        <div className="pl-gallery-tools">
          <select
            aria-label="Gallery style"
            value={style}
            onChange={(event) => {
              const next = event.target.value as Settings["style"];
              setStyle(next);
              setResults(cache.get(next) ?? new Map());
              setActive("");
            }}
          >
            {styles.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </select>
          <input
            type="search"
            aria-label="Search routes"
            placeholder="Search routes"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <span role="status">
            {error ||
              `${results.size - failures} of ${routes.length} rendered${failures ? ` · ${failures} failed` : ""}`}
          </span>
          {failures > 0 && (
            <button
              onClick={() => {
                const entries = new Map(results);
                for (const [id, result] of entries)
                  if (result === "failed") entries.delete(id);
                cache.set(style, entries);
                setResults(entries);
                setPaused(false);
                setRetry(retry + 1);
              }}
            >
              Retry failed
            </button>
          )}
          {!complete && (
            <button
              onClick={() => {
                setError("");
                setPaused(!paused);
              }}
            >
              {paused ? "Resume" : "Pause"}
            </button>
          )}
        </div>
        <progress
          value={results.size}
          max={routes.length}
          aria-label="Routes processed"
        />
      </div>
      <div className="pl-gallery-grid">
        {routes.map((track, index) => {
          const result = results.get(track.id);
          const preview = result === "failed" ? undefined : result;
          const name = preview?.name ?? track.name;
          if (!name.toLowerCase().includes(query.trim().toLowerCase()))
            return null;
          return (
            <button
              key={track.id}
              disabled={!preview}
              onClick={() => {
                if (preview) onSelect(index, style, preview.shot);
              }}
            >
              {preview ? (
                <img src={preview.url} alt="" />
              ) : (
                <span className="pl-gallery-placeholder">
                  {result === "failed"
                    ? "Couldn’t load terrain"
                    : paused
                      ? "Paused"
                      : active === track.id
                        ? "Rendering…"
                        : "Queued"}
                </span>
              )}
              <strong>{name}</strong>
              {preview && (
                <>
                  <small>
                    {preview.km} km · {preview.width.toFixed(1)} km wide ·{" "}
                    {preview.seconds}s
                  </small>
                  <small>
                    {preview.shot.name} ·{" "}
                    {Math.round(preview.shot.visible * 100)}% visible ·{" "}
                    {preview.shot.tilt}° tilt
                  </small>
                  {preview.warning && (
                    <small className="pl-gallery-warning">
                      {preview.warning}
                    </small>
                  )}
                </>
              )}
            </button>
          );
        })}
      </div>
      <div ref={host} className="pl-gallery-render" aria-hidden="true" />
    </dialog>
  );
}
