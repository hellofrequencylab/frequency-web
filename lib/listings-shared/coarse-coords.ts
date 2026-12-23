// The coordinates a listing may send to a browser. "Approximate area" used to be drawn as a circle
// around the EXACT spot, and the exact numbers rode in the page for anyone who looked. They are
// rounded here, on the server, before they leave it. PURE.

export interface Coords { lat: number; lng: number }

/** The circle that honestly covers a neighborhood-rounded point: rounding to two decimals moves a spot
 *  by up to 0.005 degrees each way, which is at most 787 m on the ground. */
export const AREA_RADIUS_M = 800

const round = (n: number, places: number) => Number(n.toFixed(places))

/** `area` is about a kilometre (two decimals), `city` about ten (one decimal). Null in, null out. */
export function coarseCoords(
  lat: number | null | undefined,
  lng: number | null | undefined,
  level: 'area' | 'city' = 'area',
): Coords | null {
  if (lat == null || lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) return null
  const places = level === 'city' ? 1 : 2
  return { lat: round(lat, places), lng: round(lng, places) }
}
