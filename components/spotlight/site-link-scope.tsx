'use client'

import { useEffect, useRef, type MouseEvent, type ReactNode } from 'react'
import { siteLocalHref, type SiteLinkMap } from '@/lib/sites/house-theme'

// A SPOTLIGHT'S DOORS GO TO THE SPACE'S WEBSITE (LIVE-3881). Owner 2026-12-15: "On a space page with a website, all links
// from the spotlight should go back to the site, not Frequency." Every theme layout draws its own anchors, so rather
// than thread the site through each kit, this one wrapper points every anchor inside it that names one of the Space's
// Frequency addresses (its page, Book, Contact, an owner page, one of its events or plans) at the same page on the
// website, through the map the site chrome itself uses (lib/sites/site-link-map.ts, siteLocalHref). The addresses are
// rewritten once mounted, so hovering and copying a link show the site, and a press is caught too for anything drawn
// later. A link with no page on the site (another Space, Frequency's own credit) is left as it is.

/** The website address for one href, or null to leave it. Absolute and relative Frequency addresses both map. PURE. */
export function spotlightSiteHref(href: string | null | undefined, map: SiteLinkMap): string | null {
  if (!href || href.startsWith('#') || /^(mailto|tel):/i.test(href)) return null
  const local = siteLocalHref(href, map)
  if (!local || local.external || local.href === href) return null
  return local.href
}

export function SiteLinkScope({ map, children }: { map: SiteLinkMap; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    for (const a of ref.current?.querySelectorAll('a[href]') ?? []) {
      const to = spotlightSiteHref(a.getAttribute('href'), map)
      if (to) a.setAttribute('href', to)
    }
  }, [map])
  const onClickCapture = (e: MouseEvent<HTMLDivElement>) => {
    const a = (e.target as Element | null)?.closest?.('a')
    const to = spotlightSiteHref(a?.getAttribute('href'), map)
    if (a && to) a.setAttribute('href', to)
  }
  return <div ref={ref} onClickCapture={onClickCapture}>{children}</div>
}
