import type { EventRow } from '@/app/(main)/events/index-data'
import { safeImageSrc } from '@/lib/safe-image-src'

// Reuse the hosting Space embed. Never infer a logo from a personal account or an inactive Space.
export function EventHostMark({ space }: { space: EventRow['host_space'] }) {
  if (space?.status !== 'active') return null
  const logo = safeImageSrc(space.brand_logo_url)
  if (!logo) return null
  return (
    // eslint-disable-next-line @next/next/no-img-element -- Space logos can be hosted on independent domains
    <img
      className="ev-host-mark"
      src={logo}
      alt=""
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
    />
  )
}
