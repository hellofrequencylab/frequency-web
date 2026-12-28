'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { COPPER_ARMORY_PAGES } from '@/components/sites/copper-armory-pages'
import { siteHref } from '../site-chrome'

// THE CONSCIOUS COPPER ARMORY EDITOR PREVIEW (LIVE-3174). The Copper Armory website is the design kit's own pages
// (components/sites/copper-armory-site.tsx), fed by the live shop, events and contact door on the server
// (copper-armory-public.tsx); it is not a block document. So the editor canvas shows the real public page for the
// selected page, served by the same SitePage a visitor gets, instead of drawing the block doc in the copper skin (the
// "hybrid" of generic blocks, New World chrome and Bold sections owners saw before). The frame grows to the page's
// height so the editor scrolls it like any other canvas; the kit's own header moves between its pages inside it.

const KIT_PAGES: readonly string[] = COPPER_ARMORY_PAGES

/** The kit page the editor's selected page opens: the same address, or Home when the kit has no such page. */
function copperArmoryPreviewSrc(siteBase: string, pageSlug: string): string {
  return siteHref(siteBase, KIT_PAGES.includes(pageSlug) ? pageSlug : 'home')
}

export function CopperArmorySitePreview({ siteBase, pageSlug, onDocument }: { siteBase: string; pageSlug: string; /** The framed page's document once it loads (same origin), so the editor can pick and move its kit sections (LIVE-4638). */ onDocument?: (doc: Document | null) => void }) {
  const frame = useRef<HTMLIFrameElement>(null)
  const [height, setHeight] = useState(1600)
  const observer = useRef<ResizeObserver | null>(null)

  const measure = useCallback(() => {
    const doc = frame.current?.contentDocument
    if (!doc?.documentElement) return
    setHeight(Math.max(900, doc.documentElement.scrollHeight))
  }, [])

  // Same-origin pages report their height; a cross-origin one keeps the default and scrolls inside the frame.
  const attach = useCallback(() => {
    observer.current?.disconnect()
    try {
      const doc = frame.current?.contentDocument
      if (!doc?.body) return
      measure()
      observer.current = new ResizeObserver(measure)
      observer.current.observe(doc.body)
      onDocument?.(doc)
    } catch {
      observer.current = null
      onDocument?.(null)
    }
  }, [measure, onDocument])

  useEffect(() => () => { observer.current?.disconnect(); onDocument?.(null) }, [onDocument])

  return (
    <iframe
      ref={frame}
      key={pageSlug}
      title="Conscious Copper Armory website preview"
      src={copperArmoryPreviewSrc(siteBase, pageSlug)}
      onLoad={attach}
      style={{ display: 'block', width: '100%', height, border: 0 }}
    />
  )
}
