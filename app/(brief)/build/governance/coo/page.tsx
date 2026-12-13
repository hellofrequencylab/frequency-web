import type { Metadata, Viewport } from 'next'
import { buildGate } from '@/app/(brief)/build/_library/gate'
import { LINK_ONLY_ROBOTS } from '@/lib/seo/link-only'
import { PrivatePageTracker } from '@/components/frequency/site/shell/private-page-tracker'
import { GovernanceDoc } from '../governance-doc'
import { COO_HTML } from './coo-html'
import './coo.css'

// /build/governance/coo: Chief Operating Officer, role and requirements (owner 2026-12-13). A light
// Commons document on a Stage page, with the same content as the PDF at
// /downloads/frequency-coo-role-and-requirements.pdf. It states the working valuation, buy-in price and
// profit split, so it stays LINK-ONLY (owner 2026-12-13): noindex, out of the nav and app/sitemap.ts, and
// the PDF carries X-Robots-Tag noindex (next.config.ts). Generated from the design handoff (docs/HOW-BRIEF.md).
const TITLE = 'Chief Operating Officer · Role and requirements'
const DESCRIPTION = 'The first position after the Janitor: runs Frequency day to day, across Frequency Labs and Frequency Foundation, and owns a real stake in it.'
const IMAGE = '/brand/frequency/photos/gathering-04.jpg'

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  robots: LINK_ONLY_ROBOTS,
  openGraph: { title: TITLE, description: DESCRIPTION, url: '/build/governance/coo', type: 'article', siteName: 'Frequency', images: [IMAGE] },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION },
  referrer: 'strict-origin-when-cross-origin',
}

export const viewport: Viewport = { themeColor: '#0A0612', colorScheme: 'dark' } // token-ok: browser chrome colour is a meta tag value, it cannot read a CSS variable

// Per viewer: every /build page sits behind the library gate (LIVE-3691, app/(brief)/build/_library/gate.tsx).
export const dynamic = 'force-dynamic'

export default async function BuildCooPage() {
  const locked = await buildGate('coo')
  if (locked) return locked
  return (
    <>
      <GovernanceDoc html={COO_HTML} />
      <PrivatePageTracker page="/build/governance/coo" />
    </>
  )
}
