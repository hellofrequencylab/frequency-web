'use client'

import { useEffect } from 'react'
import { originalFromCardUrl } from '@/lib/events/card-photo'

// THE CARD PHOTO FALLBACK (PERF-047). The events list draws each photo from its card-size copy
// (lib/events/card-photo.ts). A photo uploaded since the last hourly `card-photos` run has no copy yet,
// so its card request 404s. This one listener swaps any such <img class="ev-ph"> back to the full-size
// original: on error from now on (error does not bubble, so it listens in the capture phase), and once on
// mount for any image that already failed before this script ran. Renders nothing.

function restore(img: HTMLImageElement) {
  const full = originalFromCardUrl(img.src)
  // A missing thumbnail falls back to the original, then to a local subject photo.
  // If that image or a host logo also fails, leave the artwork underneath visible.
  const fallback = img.dataset.fallback
  if (full && img.src !== full) img.src = full
  else if (fallback && img.getAttribute('src') !== fallback) {
    img.src = fallback
    img.style.objectPosition = 'center'
  } else img.hidden = true
}

export function CardPhotoFallback() {
  useEffect(() => {
    const onError = (event: Event) => {
      const el = event.target
      if (el instanceof HTMLImageElement && el.matches('img.ev-ph, img.ev-host-mark')) restore(el)
    }
    const onLoad = (event: Event) => {
      const el = event.target
      if (el instanceof HTMLImageElement && el.hidden && el.matches('img.ev-ph, img.ev-host-mark')) el.hidden = false
    }
    document.addEventListener('load', onLoad, true)
    document.addEventListener('error', onError, true)
    document.querySelectorAll<HTMLImageElement>('img.ev-ph, img.ev-host-mark').forEach((img) => {
      if (img.complete && img.naturalWidth === 0) restore(img)
    })
    return () => {
      document.removeEventListener('load', onLoad, true)
      document.removeEventListener('error', onError, true)
    }
  }, [])
  return null
}
