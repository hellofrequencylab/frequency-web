'use client'

import { MapCanvas } from '@/components/maps/map-canvas'
import { AREA_RADIUS_M } from '@/lib/listings-shared/coarse-coords'


// The map canvas for a listing's pickup location. `precise` switches between a soft area
// circle (default, privacy-safe) and an exact pin — the area is a REAL geographic circle,
// so it covers the same ground at any zoom. The center arrives already rounded.
//
// Composes the map seam (ADR-901) instead of a map library directly: Google when a browsable
// key is configured, MapLibre + keyless OpenFreeMap tiles otherwise. Loaded only on the
// client (via next/dynamic, ssr:false) so no map engine runs on the server.
export default function ListingLocationMapCanvas({
  lat,
  lng,
  precise,
}: {
  lat: number
  lng: number
  precise: boolean
}) {
  return (
    <MapCanvas
      center={[lng, lat]}
      zoom={precise ? 15 : 13}
      pins={precise ? [{ id: 'pickup', lat, lng }] : []}
      area={precise ? null : { lat, lng, radiusM: AREA_RADIUS_M }}
      className="h-full w-full"
    />
  )
}
