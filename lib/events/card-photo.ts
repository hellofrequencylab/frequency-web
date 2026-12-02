// CARD-SIZE EVENT PHOTOS (PERF-047).
//
// scripts/make-card-photos.mjs (the hourly `card-photos` workflow) writes an 800 px WebP copy of every
// photo in the public `event-media` bucket to `_cards/<the same path>`. The events list asks for that
// copy instead of the full upload: a card on a phone is ~360 px wide, and the photo is the page's
// largest paint. No paid optimizer and no Next image route (owner ruling PERF-012): it is a plain stored
// file on the same CDN.
//
// A photo uploaded since the last run has no card yet. The page then falls back to the original
// (components/frequency/members/events/card-photo-fallback.tsx), which is why the original's URL is
// recoverable from the card's by removing the prefix. Pure, so card-photo.test.ts drives it.

export const CARD_PHOTO_PREFIX = '_cards'

/** The storage path of a photo's card-size copy in the same bucket. */
export function cardPhotoPath(path: string): string {
  return `${CARD_PHOTO_PREFIX}/${path.replace(/^\/+/, '')}`
}

const CARD_SEGMENT = `/event-media/${CARD_PHOTO_PREFIX}/`

/** The full-size original behind a card URL, or null when the URL is not a card. */
export function originalFromCardUrl(url: string): string | null {
  const at = url.indexOf(CARD_SEGMENT)
  if (at < 0) return null
  return `${url.slice(0, at)}/event-media/${url.slice(at + CARD_SEGMENT.length)}`
}
