'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState, type ReactNode } from 'react'
import { FqIcon, type FqIconName } from '@/components/frequency/icon'

// THE MARKETPLACE AREA BAR (design_handoff_marketplace_redesign §2, replacing the LIVE-1027 header).
// One glass pill of area tabs (Market, Events, Classifieds, Housing, Frequency Store), each with its
// icon; the active tab wears the action accent. Under it, the closable area tip. Mounted once by the
// Marketplace route group layout, so crossing areas swaps only the body beneath. The active door is
// read from the URL. Doors arrive from the server (FqMarketAreas), so a hidden area never renders.
// The page body draws its own h1 (SCAN-1546): this bar carries no heading.

export interface FqAreaDoor {
  key: string
  href: string
  label: string
  icon: FqIconName
}

/** The tip under each area's page head (§2), keyed by door. */
export const AREA_TIPS: Record<string, { label: string; tip: string }> = {
  makers: {
    label: 'Market',
    tip: 'Listings from Spaces check out right on the page. Listings from members are marked Message to buy, and you arrange payment with them.',
  },
  events: {
    label: 'Events',
    tip: "Ticketed events from Spaces, picked for this market. Free and public events live on What's happening.",
  },
  market: {
    label: 'Classifieds',
    tip: 'A neighbor board for offers, free things, loans and requests. You meet up to swap. Nothing is paid here.',
  },
  housing: { label: 'Housing', tip: 'Rooms and places from members. Message the lister to set up a viewing.' },
  shop: { label: 'Frequency Store', tip: 'Goods made by Frequency. They check out on their own, apart from other sellers.' },
}

const isActive = (path: string, href: string) => {
  const base = href.split('?')[0]
  return path === base || path.startsWith(`${base}/`)
}

const TIP_KEY = 'fq-market-tips-closed'

function readClosed(): string[] {
  try {
    return JSON.parse(window.localStorage.getItem(TIP_KEY) ?? '[]') as string[]
  } catch {
    return []
  }
}

/** The closable area tip. Each index body renders it under its page head; closed tips stay closed. */
export function FqAreaTip({ area }: { area: string }) {
  const door = AREA_TIPS[area] ? { key: area, ...AREA_TIPS[area] } : null
  const [closed, setClosed] = useState<string[] | null>(null)
  useEffect(() => {
    const id = requestAnimationFrame(() => setClosed(readClosed()))
    return () => cancelAnimationFrame(id)
  }, [])
  if (!door || closed === null || closed.includes(door.key)) return null
  const close = () => {
    const next = [...closed, door.key]
    setClosed(next)
    try {
      window.localStorage.setItem(TIP_KEY, JSON.stringify(next))
    } catch {
      /* storage blocked: the tip just returns next visit */
    }
  }
  return (
    <aside className="mk-tip" aria-label={`About ${door.label}`}>
      <p>
        <strong>{door.label}.</strong> {door.tip}
      </p>
      <button type="button" className="btn sm" onClick={close}>
        Got it
      </button>
    </aside>
  )
}

export function FqMarketHeader({ doors }: { doors: FqAreaDoor[] }) {
  const path = usePathname() ?? ''
  // The longest matching door wins, so /market/events lights Events, not Market.
  const active = [...doors].sort((a, b) => b.href.length - a.href.length).find((d) => isActive(path, d.href))
  return (
    <>
      <nav className="mk-areas" aria-label="Marketplace areas">
        <div className="mk-areas-pill">
          {doors.map((d) => {
            const on = d.key === active?.key
            return (
              <Link key={d.key} href={d.href} className={on ? 'mk-area on' : 'mk-area'} aria-current={on ? 'page' : undefined}>
                <FqIcon name={d.icon} />
                {d.label}
              </Link>
            )
          })}
        </div>
      </nav>
    </>
  )
}

// Keyed by area so crossing areas remounts only this wrapper and replays the slide-in; the bar
// above never remounts. Reduced-motion viewers get no animation (CSS).
export function FqMarketSlide({ children }: { children: ReactNode }) {
  const path = usePathname() ?? ''
  const area = path.split('/')[1] ?? ''
  return (
    <div key={area} className="fqm-slide">
      {children}
    </div>
  )
}
