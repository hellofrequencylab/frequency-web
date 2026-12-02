'use client'

import { useEffect } from 'react'
import { originalFromCardUrl } from '@/lib/events/card-photo'

// THE CARD PHOTO FALLBACK (PERF-047). The events list draws each photo from its card-size copy
// (lib/events/card-photo.ts). A photo uploaded since the last hourly `card-photos` run has no copy yet,
// so its card request 404s. This one listener swaps any such <img class="ev-ph"> back to the full-size
// original: on error from now on (error does not bubble, so it listens in the capture phase), and once on
// mount for any image that already failed before this script ran. Renders nothing.

function restore(img: HTMLImageElement) {
  const full = originalFromCardUrl(img.currentSrc || img.src)
  if (full && img.src !== full) img.src = full
}

export function CardPhotoFallback() {
  useEffect(() => {
    const onError = (event: Event) => {
      const el = event.target
      if (el instanceof HTMLImageElement && el.classList.contains('ev-ph')) restore(el)
    }
    document.addEventListener('error', onError, true)
    document.querySelectorAll<HTMLImageElement>('img.ev-ph').forEach((img) => {
      if (img.complete && img.naturalWidth === 0) restore(img)
    })
    return () => document.removeEventListener('error', onError, true)
  }, [])
  return null
}
