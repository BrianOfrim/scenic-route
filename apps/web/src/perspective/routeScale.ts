// Width of the terrain square in metres at its Web Mercator centre.
export function frameMeters(span: number, cy: number) {
  return (span * 40075016.686) / Math.cosh(Math.PI * (1 - 2 * cy));
}

export function regionalStrength(meters: number) {
  return Math.max(0, Math.min(1, (meters - 40_000) / 80_000));
}
