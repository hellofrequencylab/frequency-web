'use client'

import { useEffect, useState, type RefObject } from 'react'

// THE MONEY GATE ON A GOOGLE MAP (SCAN-904). Google bills every `new google.maps.Map()` (a "dynamic map
// load"), not the script. Under Frequency a Google map is therefore not built until its box is within
// NEAR_PX of the viewport: a map further down the page that nobody scrolls to never bills, and a pane
// the layout hides (display:none never intersects) never bills at all. The one script loader
// (lib/maps/google-loader.ts) is shared by every map, so this gates the build, not a second loader.
//
// AFTER THE PAGE, TOO (PERF-044). Near is not enough on /events: the map tile sits in the first screen,
// so on a throttled phone Google's ~520 ms of map scripts and their tiles downloaded alongside the
// page's largest paint (a 146 KB event photo that took 4.9 s to arrive, /events at 6.3 s on
// 2026-12-02). Under Frequency a map therefore also waits for the window `load` event and the
// browser's next idle moment. The map still builds on its own; it just stops racing the page.
//
// Under DAWN the gate is off and the map builds on mount, exactly as before. A browser without
// IntersectionObserver also builds on mount: a map that never appears would be worse than one load.

/** How close (px) a map may get to the viewport before it is built, so it is ready as it scrolls in. */
const NEAR_PX = 200

function gated(): boolean {
  if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') return false
  return document.documentElement.dataset.design === 'frequency'
}

/** Longest wait for an idle moment after `load` before the map builds anyway (ms). */
const IDLE_TIMEOUT_MS = 2000

/** Calls `run` once the window has loaded and the browser is idle. Returns a cancel. */
export function afterPageLoad(run: () => void): () => void {
  let idle: number | null = null
  let timer: ReturnType<typeof setTimeout> | null = null
  const schedule = () => {
    if (typeof window.requestIdleCallback === 'function') idle = window.requestIdleCallback(run, { timeout: IDLE_TIMEOUT_MS })
    else timer = setTimeout(run, 0)
  }
  if (document.readyState === 'complete') schedule()
  else window.addEventListener('load', schedule, { once: true })
  return () => {
    window.removeEventListener('load', schedule)
    if (idle !== null && typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(idle)
    if (timer !== null) clearTimeout(timer)
  }
}

/** True once `ref`'s element has come within NEAR_PX of the viewport AND the page has loaded (or at
 *  once, when ungated). Latches: a map that scrolls back out keeps its one load instead of being rebuilt. */
export function useNearViewport(ref: RefObject<HTMLElement | null>): boolean {
  const [near, setNear] = useState(() => !gated())
  const [loaded, setLoaded] = useState(() => !gated())
  useEffect(() => {
    if (loaded) return
    return afterPageLoad(() => setLoaded(true))
  }, [loaded])
  useEffect(() => {
    const el = ref.current
    if (near || !el) return
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setNear(true)
          io.disconnect()
        }
      },
      { rootMargin: `${NEAR_PX}px` },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [ref, near])
  return near && loaded
}
