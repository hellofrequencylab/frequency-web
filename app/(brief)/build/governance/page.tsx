import type { Metadata, Viewport } from 'next'
import { LINK_ONLY_ROBOTS } from '@/lib/seo/link-only'
import { PrivatePageTracker } from '@/components/frequency/site/shell/private-page-tracker'
import { GovernanceDoc } from './governance-doc'
import { GOVERNANCE_HTML } from './governance-html'
import './governance.css'

// /build/governance: Governance & Org Structure (owner 2026-12-13). Who decides, who runs it, who holds it
// and who owns it, for owners, candidates and partners. LINK-ONLY like every /build page: noindex, out of
// the nav and app/sitemap.ts, listed only on the /build index. Generated from the design handoff; see
// docs/HOW-BRIEF.md. The Roadmap section is held back until its phase names exist (owner 2026-12-13).
const TITLE = 'Governance & Org Structure'
const DESCRIPTION = "How Frequency is led: the Women's Council governs both organizations, the COO runs them day to day, and the Janitor holds the environment so everyone else can succeed."
const IMAGE = '/brand/frequency/photos/day-meditation-circle.jpg'

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  robots: LINK_ONLY_ROBOTS,
  openGraph: { title: TITLE, description: DESCRIPTION, url: '/build/governance', type: 'article', siteName: 'Frequency', images: [IMAGE] },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION },
  referrer: 'strict-origin-when-cross-origin',
}

export const viewport: Viewport = { themeColor: '#0A0612', colorScheme: 'dark' } // token-ok: browser chrome colour is a meta tag value, it cannot read a CSS variable

// Static: the page reads no request data (?tab= and the ?r= reader code are read client-side).
export const dynamic = 'force-static'

export default function BuildGovernancePage() {
  return (
    <>
      <GovernanceDoc html={GOVERNANCE_HTML} />
      <PrivatePageTracker page="/build/governance" />
    </>
  )
}
