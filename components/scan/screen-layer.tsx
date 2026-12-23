'use client'

import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useIsClient } from '@/components/ui/use-is-client'

// THE CAMERA SCREEN'S LAYER (LIVE-4733). A scanner is `fixed inset-0`, but inside the page column it is
// stacked under the site header, so the menu showed through the event title. This lifts it to the kit
// root, over the header, where the kit's button styles still apply. Children mount once the root exists,
// so a camera effect always finds its video element.
/** `title`: the page's heading for people who cannot see the camera, when the screen shows none itself. */
export function ScreenLayer({ title, children }: { title?: string; children: ReactNode }) {
  if (!useIsClient()) return null
  return createPortal(
    <div className="relative z-[80]">
      {title && <h1 className="sr-only">{title}</h1>}
      {children}
    </div>,
    document.querySelector('[data-kit="members"]') ?? document.body,
  )
}
