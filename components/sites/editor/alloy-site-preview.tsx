'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { ALLOY_PAGES } from '@/components/sites/alloy-pages'
import { siteHref } from '../site-chrome'

// THE ALLOY EDITOR PREVIEW (LIVE-4291). Alloy's kit pages (components/sites/alloy-site.tsx) are drawn from the Space's own
// live shop, events, plans, questions and reviews on the server (alloy-public.tsx); they are not a block document. Once the
// published site wears Alloy, the editor canvas shows the real public page for the selected page, served by the same
// SitePage a visitor gets. Before that (a draft trying Alloy on), the canvas keeps drawing the block doc in Alloy's skin.
// The frame grows to the page's height so the editor scrolls it like any other canvas.

const KIT_PAGES: readonly string[] = ALLOY_PAGES

export function AlloySitePreview({ siteBase, pageSlug, onDocument }: { siteBase: string; pageSlug: string; /** The framed page's document once it loads (same origin), so the editor can pick and move its kit sections (LIVE-4638). */ onDocument?: (doc: Document | null) => void }) {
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
      title="Website preview"
      src={siteHref(siteBase, KIT_PAGES.includes(pageSlug) ? pageSlug : 'home')}
      onLoad={attach}
      style={{ display: 'block', width: '100%', height, border: 0 }}
    />
  )
}
