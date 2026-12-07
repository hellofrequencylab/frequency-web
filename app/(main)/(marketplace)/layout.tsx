import type { ReactNode } from 'react'
import '@/app/themes/active/members-market'
import { MarketAreaPin } from '@/components/marketplace/market-area-pin'
import { MarketSlide } from '@/components/marketplace/market-slide'

// The Marketplace route group's shared layout (LIVE-1027). Market, Store, Classifieds and Housing sit
// under ONE layout, so the area bar is a single mounted instance: navigating between areas swaps only
// {children} beneath it, with no re-mount and no reload. The group adds no URL segment. Each area keeps
// its own layout for the last-visited cookie (ADR-868). `.fqm-market` scopes the redesign's warm day
// inks and sand canvas to these pages (design_handoff_marketplace_redesign §1).
export default function MarketplaceGroupLayout({ children }: { children: ReactNode }) {
  return (
    <div className="fqm-market">
      <MarketAreaPin />
      <MarketSlide>{children}</MarketSlide>
    </div>
  )
}
