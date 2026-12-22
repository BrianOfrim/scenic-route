import { useEffect, useRef, useState } from "react";
import {
  createScene,
  styles,
  visibility,
  type Settings,
  type View,
} from "./scene";
import { raster, readTrack } from "./terrain";
import big from "../../../../examples/canadian-routes/parks-big-beehive.gpx?raw";
import ice from "../../../../examples/canadian-routes/icefields-parkway.gpx?raw";
import cabot from "../../../../examples/canadian-routes/cabot-trail.gpx?raw";
import canal from "../../../../examples/canadian-routes/ottawa-rideau-canal-west.gpx?raw";
import "./lab.css";

const routes = [
  { name: "Big Beehive", place: "Banff • Alberta", km: "2.7", xml: big },
  {
    name: "Icefields Parkway",
    place: "Canadian Rockies • Alberta",
    km: "228",
    xml: ice,
  },
  {
    name: "Cabot Trail",
    place: "Cape Breton • Nova Scotia",
    km: "294",
    xml: cabot,
  },
  {
    name: "Rideau Canal Western Pathway",
    place: "Ottawa • Ontario",
    km: "8.1",
    xml: canal,
  },
];
const hints = [
  "Porcelain relief",
  "Aerial imagery",
  "Elevation contours",
  "Miniature landscape",
  "Dusk & haze",
];

export function Lab() {
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<ReturnType<typeof createScene> | null>(null);
  const [route, setRoute] = useState(0);
  const [retry, setRetry] = useState(0);
  const [settings, setSettings] = useState<Settings>({
    style: "Sculpted",
    height: 1,
    mode: "Ghosted",
  });
  const [view, setView] = useState<View>({ angle: 50, bearing: 0, zoom: 1 });
  const [state, setState] = useState("Loading elevation…");
  const [image, setImage] = useState("");
  const track = routes[route];
  const aerial = settings.style === "Alpine";
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    setState("Loading elevation…");
    setImage("");
    async function load() {
      const frame = readTrack(track.xml);
      const heights = await raster(frame, false, signal);
      if (signal.aborted) return;
      scene.current = createScene(host.current!, frame, heights, setView);
      setState("");
    }
    load().catch((error) => {
      if (!signal.aborted) {
        console.error(error);
        setState(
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
    scene.current?.apply(settings);
  }, [settings, state]);
  useEffect(() => {
    if (!aerial || state || image === "ready" || !scene.current) return;
    const controller = new AbortController();
    raster(readTrack(track.xml), true, controller.signal)
      .then((photo) => {
        if (controller.signal.aborted) return;
        scene.current?.setPhoto(photo);
        setImage("ready");
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setImage(
            "Imagery unavailable. Check your connection or choose another style.",
          );
      });
    return () => controller.abort();
  }, [aerial, state, track, retry, image]);
  const message =
    state || (aerial && image !== "ready" ? image || "Loading imagery…" : "");
  const loading = message.startsWith("Loading");
  return (
    <main className="pl" data-style={settings.style}>
      <section className="pl-stage" aria-label="Terrain viewer">
        <div className="pl-host" ref={host} />
        <header>
          <div className="pl-label">
            {track.place} &nbsp; / &nbsp; {track.km} km
          </div>
          <h1>{track.name}</h1>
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
        <footer>
          <a href="https://registry.opendata.aws/terrain-tiles/">
            Mapzen Terrain · AWS
          </a>{" "}
          ·{" "}
          <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md">
            NRCan & other sources
          </a>{" "}
          ·{" "}
          {route === 0 ? (
            <a href="https://open.canada.ca/en/open-government-licence-canada">
              Parks Canada · OGL Canada
            </a>
          ) : (
            <a href="https://www.openstreetmap.org/copyright">
              © OpenStreetMap contributors
            </a>
          )}
          {aerial && (
            <>
              {" "}
              ·{" "}
              <a href="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer">
                World Imagery © Esri, Maxar, Earthstar Geographics and the GIS
                User Community
              </a>
            </>
          )}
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
            setRoute(Number(e.target.value));
            setSettings({ ...settings, height: 1 });
          }}
        >
          {routes.map((r, i) => (
            <option key={r.name} value={i}>
              {r.name}
            </option>
          ))}
        </select>
        <h2 className="pl-label">Landscape</h2>
        <div className="pl-options">
          {styles.map((style, i) => (
            <button
              key={style}
              aria-pressed={settings.style === style}
              onClick={() => setSettings({ ...settings, style })}
            >
              <span className={"pl-chip pl-chip" + i} />
              <span>
                {style}
                <small>{hints[i]}</small>
              </span>
            </button>
          ))}
        </div>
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
        <p>
          Drag to rotate and tilt. Scroll or pinch to zoom. Right-drag to pan.
        </p>
      </aside>
    </main>
  );
}
