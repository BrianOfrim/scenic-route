import { endpointDots, type Endpoints, type Finish } from "./artwork";

export function EndpointMarkers({
  finish,
  endpoints,
  width,
  height,
}: {
  finish: Finish;
  endpoints?: Endpoints;
  width: number;
  height: number;
}) {
  const dots = endpointDots(finish, endpoints, width, height);
  if (!dots.length) return null;
  return (
    <svg
      aria-hidden="true"
      className="ps-markers"
      width="100%"
      height="100%"
      viewBox={`0 0 ${width} ${height}`}
    >
      {dots.map((dot, i) => (
        <circle key={i} {...dot} />
      ))}
    </svg>
  );
}
