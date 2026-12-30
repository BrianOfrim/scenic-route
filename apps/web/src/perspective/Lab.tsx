import { RouteGallery } from "./RouteGallery";
import { loadLandscape, routes } from "./routes";
import type { Shot } from "./scout";
import { CameraTools } from "./CameraTools";
import { features, microsoftFeature } from "./parks";
import { defaults, details, type Layers, type Detail } from "./nature";
import { useEffect, useRef, useState } from "react";
import {
  createScene,
  styles,
  visibility,
  type Settings,
  type View,
} from "./scene";
import "./lab.css";

const hints = {
  Alpine: "Aerial imagery · AI reference",
  Diorama: "Procedural miniature",
};

export function Lab() {
  const credits = useRef<HTMLElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<ReturnType<typeof createScene> | null>(null);
  const [route, setRoute] = useState(0);
  const [retry, setRetry] = useState(0);
  const [settings, setSettings] = useState<Settings>({
    style: "Diorama",
    layers: defaults,
    osm: false,
    opacity: 0.7,
    height: 1,
    mode: "Ghosted",
  });
  const [available, setAvailable] = useState<Partial<Layers>>();
  const [view, setView] = useState<View>({ angle: 50, bearing: 0, zoom: 1 });
  const [message, setMessage] = useState("Loading landscape…");
  const [hasTiles, setHasTiles] = useState(false);
  const [microsoftCount, setMicrosoftCount] = useState(0);
  const [mapState, setMapState] = useState<"ready" | "unavailable">();
  const track = routes[route];
  const [gallery, setGallery] = useState(false);
  const [detailsForRoute, setDetailsForRoute] = useState<{
    name: string;
    km: string;
    id: string;
  }>();
  const pendingShot = useRef<Shot | undefined>(undefined);
  const info = detailsForRoute?.id === track.id ? detailsForRoute : track;
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    setMessage("Loading landscape…");
    setMapState(undefined);
    setHasTiles(false);
    setMicrosoftCount(0);
    async function load() {
      const { frame, heights, image, parkMap, regions, name, km } =
        await loadLandscape(track, signal);
      setDetailsForRoute({ name, km, id: track.id });
      setHasTiles(!!parkMap || !!regions?.some((r) => r.water));
      setMicrosoftCount(parkMap?.microsoftCount ?? 0);
      if (frame.meters <= 10000) setMapState(parkMap ? "ready" : "unavailable");
      scene.current = createScene(
        host.current!,
        frame,
        heights,
        image,
        setView,
        parkMap,
        regions,
      );
      if (pendingShot.current) {
        scene.current.setAspect(1.5);
        scene.current.fly(pendingShot.current);
        pendingShot.current = undefined;
      }
      setMessage("");
    }
    load().catch((error) => {
      if (!signal.aborted) {
        console.error(error);
        controller.abort();
        setMessage(
          "Couldn’t load the landscape. Check your connection and WebGL support.",
        );
      }
    });
    return () => {
      controller.abort();
      scene.current?.dispose();
      scene.current = null;
    };
  }, [track, retry]);
  useEffect(() => {
    setAvailable(scene.current?.apply(settings));
  }, [settings, message]);
  const loading = message.startsWith("Loading");
  return (
    <main className="pl" data-style={settings.style}>
      <section className="pl-stage" aria-label="Terrain viewer">
        <div className="pl-host" ref={host} />
        <header>
          <div className="pl-label">
            {track.place} &nbsp; / &nbsp; {info.km && <span>{info.km} km</span>}
          </div>
          <h1>{info.name}</h1>
        </header>
        <div
          className="pl-north"
          style={{ transform: "rotate(" + view.bearing + "deg)" }}
        >
          N<span />
        </div>
        {message && (
          <div className="pl-message" role="status">
            {message}
            {!loading && (
              <button onClick={() => setRetry((r) => r + 1)}>Retry</button>
            )}
          </div>
        )}
        <div className="pl-tools">
          <button
            aria-label="Zoom in"
            onClick={() => scene.current?.zoom(0.75)}
          >
            +
          </button>
          <button
            aria-label="Zoom out"
            onClick={() => scene.current?.zoom(1.33)}
          >
            −
          </button>
          <button onClick={() => scene.current?.reset(true)}>Detail</button>
          <button
            onClick={() => {
              setSettings({ ...settings, height: 1 });
              scene.current?.reset();
            }}
          >
            ↺ Reset view
          </button>
        </div>
        <div className="pl-stats">
          {view.angle}° tilt &nbsp; / &nbsp; {view.zoom.toFixed(1)}× zoom
        </div>
        <footer ref={credits}>
          <a href="https://registry.opendata.aws/terrain-tiles/">
            Mapzen Terrain · AWS
          </a>{" "}
          ·{" "}
          <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md">
            NRCan & other sources
          </a>{" "}
          ·{" "}
          {hasTiles && (
            <>
              <a href="https://openfreemap.org">OpenFreeMap</a> ·{" "}
              <a href="https://openmaptiles.org">© OpenMapTiles</a> ·{" "}
            </>
          )}
          {microsoftCount > 0 &&
            (settings.style === "Diorama" || settings.osm) && (
              <>
                <a href="https://github.com/microsoft/CanadianBuildingFootprints">
                  © Microsoft Canadian Building Footprints
                </a>{" "}
                (
                <a href="https://opendatacommons.org/licenses/odbl/1-0/">
                  ODbL
                </a>
                ) ·{" "}
              </>
            )}
          {track.parks && (
            <a href="https://open.canada.ca/en/open-government-licence-canada">
              Parks Canada · OGL Canada
            </a>
          )}
          {((!track.parks && !track.local) || hasTiles) && (
            <>
              {track.parks && " · "}
              <a href="https://www.openstreetmap.org/copyright">
                © OpenStreetMap contributors
              </a>
            </>
          )}{" "}
          ·{" "}
          <a href="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer">
            World Imagery © Esri, Maxar, Earthstar Geographics and the GIS User
            Community
          </a>
        </footer>
      </section>
      <aside>
        <div className="pl-brand">
          <svg
            width="32"
            height="28"
            viewBox="0 0 32 28"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
          >
            <path d="M1 23L13 4l6 10 4-6 8 15H1Zm12 0 6-9" />
          </svg>
          Perspective Lab
        </div>
        <label className="pl-label" htmlFor="pl-route">
          Sample route
        </label>
        <select
          id="pl-route"
          value={route}
          onChange={(e) => {
            pendingShot.current = undefined;
            setRoute(Number(e.target.value));
            setSettings({ ...settings, height: 1 });
          }}
        >
          {routes.map((r, i) => (
            <option key={r.id} value={i}>
              {r.id === track.id ? info.name : r.name}
            </option>
          ))}
        </select>
        <button className="pl-gallery-open" onClick={() => setGallery(true)}>
          Route testing gallery
        </button>
        {gallery && (
          <RouteGallery
            settings={settings}
            onClose={() => setGallery(false)}
            onSelect={(index, style, shot) => {
              setGallery(false);
              pendingShot.current = shot;
              setSettings({
                ...settings,
                style,
                layers: defaults,
                height: 1,
                mode: "Ghosted",
                osm: false,
              });
              setRoute(index);
              setRetry(retry + 1);
            }}
          />
        )}
        <h2 className="pl-label">Style</h2>
        <div className="pl-options">
          {styles.map((style) => (
            <button
              key={style}
              aria-pressed={settings.style === style}
              onClick={() => setSettings({ ...settings, style })}
            >
              <span className="pl-chip" data-style={style} />
              <span>
                {style}
                <small>{hints[style]}</small>
              </span>
            </button>
          ))}
        </div>
        {!message && scene.current && (
          <CameraTools
            scene={scene.current}
            settings={settings}
            title={info.name}
            credits={() => credits.current?.innerText ?? ""}
          />
        )}
        <label className="pl-label" htmlFor="pl-scale">
          Terrain height <output>{settings.height.toFixed(1)}×</output>
        </label>
        <input
          id="pl-scale"
          type="range"
          min=".5"
          max={route === 0 ? 2 : 6}
          step=".1"
          value={settings.height}
          onChange={(e) =>
            setSettings({ ...settings, height: Number(e.target.value) })
          }
        />
        <h2 className="pl-label">Route visibility</h2>
        <div className="pl-switch">
          {visibility.map((mode) => (
            <button
              key={mode}
              aria-pressed={settings.mode === mode}
              onClick={() => setSettings({ ...settings, mode })}
            >
              {mode}
            </button>
          ))}
        </div>
        {settings.style === "Diorama" && (
          <fieldset className="pl-nature">
            <legend className="pl-label">Diorama layers</legend>
            {(Object.keys(details) as Detail[]).map((key) => {
              const inactive = available?.[key] === false;
              return (
                <label
                  key={key}
                  title={
                    inactive
                      ? "Not visible on this terrain or at this scale"
                      : undefined
                  }
                >
                  <input
                    type="checkbox"
                    checked={!inactive && settings.layers[key]}
                    disabled={inactive}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        layers: { ...settings.layers, [key]: e.target.checked },
                      })
                    }
                  />
                  {details[key]}
                </label>
              );
            })}
          </fieldset>
        )}
        {mapState === "ready" && (
          <div className="pl-osm">
            <label>
              <input
                type="checkbox"
                checked={settings.osm}
                onChange={(e) =>
                  setSettings({ ...settings, osm: e.target.checked })
                }
              />
              {microsoftCount ? "OSM & Microsoft features" : "OSM features"}
            </label>
            {settings.osm && (
              <>
                <ul>
                  {features
                    .filter(
                      (feature) =>
                        feature !== microsoftFeature || microsoftCount > 0,
                    )
                    .map((feature) => (
                      <li key={feature.label}>
                        <span style={{ backgroundColor: feature.color }} />
                        {feature.label}
                        {feature === microsoftFeature &&
                          ` (${microsoftCount.toLocaleString()})`}
                      </li>
                    ))}
                </ul>
                <label htmlFor="pl-opacity">
                  Overlay opacity{" "}
                  <output>{Math.round(settings.opacity * 100)}%</output>
                </label>
                <input
                  id="pl-opacity"
                  type="range"
                  min="0"
                  max="1"
                  step=".05"
                  value={settings.opacity}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      opacity: Number(e.target.value),
                    })
                  }
                />
              </>
            )}
          </div>
        )}
        {mapState === "unavailable" && (
          <p role="status">
            OSM features unavailable.
            {settings.style === "Diorama" &&
              " Using imagery for tree placement."}
          </p>
        )}
        <p>
          Drag to rotate and tilt. Scroll or pinch to zoom. Right-drag to pan.
        </p>
      </aside>
    </main>
  );
}
