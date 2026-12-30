'use client'

import { useEffect, useRef, useState } from 'react'
import type { StyledMap } from '@/lib/mindmap-studio/guide'

/** A Space's map in the system map's four styles: Exchange, Cycle, Orbit and Tree. The renderer runs in a sandbox
 *  with an opaque origin, so it can neither read this page nor act for the member. It only receives the map. */
export function MapCanvas({ map, className = '', src = '/apps/mindmap-studio/canvas' }: {
  map: StyledMap; className?: string
  /** The member app's renderer by default. Guest pages pass the public copy (/tools/mindmap/canvas). */
  src?: string
}) {
  const frame = useRef<HTMLIFrameElement>(null)
  // Counts the frame's hellos. The map also goes out unasked, because a frame drawn on the server can finish loading
  // and say hello before this page listens.
  const [hello, heard] = useState(0)
  useEffect(() => {
    const hear = (event: MessageEvent) => {
      if (event.source && event.source === frame.current?.contentWindow && event.data?.ownMapReady) heard(n => n + 1)
    }
    window.addEventListener('message', hear)
    return () => window.removeEventListener('message', hear)
  }, [])
  const sent = JSON.stringify(map)
  useEffect(() => {
    // Typing redraws the map once the person pauses. The sandbox has no origin to name, and the map is their own.
    const wait = setTimeout(() => frame.current?.contentWindow?.postMessage({ ownMap: JSON.parse(sent) }, '*'), 180)
    return () => clearTimeout(wait)
  }, [hello, sent])
  return (
    <iframe ref={frame} title={map.name + ' map'} src={src}
      sandbox="allow-scripts allow-downloads allow-popups allow-popups-to-escape-sandbox"
      className={'block w-full rounded-card border border-border bg-surface ' + className} />
  )
}
