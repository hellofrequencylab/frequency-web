import type { Metadata, Viewport } from 'next'
import { buildGate } from '@/app/(brief)/build/_library/gate'
import { LINK_ONLY_ROBOTS } from '@/lib/seo/link-only'
import { PrivatePageTracker } from '@/components/frequency/site/shell/private-page-tracker'
import { GovernanceDoc } from '../../governance-doc'
import { COO_JOB_HTML } from './jd-html'
import '../coo.css'

// /build/governance/coo/job-description: the Frequency COO Job Description (owner 2026-12-13, copy verbatim),
// on the COO role page's shell and Commons document sheet, with the same content as the PDF at
// /downloads/frequency-coo-job-description.pdf. In the gated /build library (Job descriptions shelf, LIVE-3693):
// LINK-ONLY, noindex, out of the nav and app/sitemap.ts; the PDF carries X-Robots-Tag noindex (next.config.ts).
const TITLE = 'Frequency COO Job Description'
const DESCRIPTION = 'The Janitor holds the ground and the COO moves the energy. The person who brings Frequency to life, across Frequency Labs and Frequency Foundation.'
const IMAGE = '/brand/frequency/photos/gathering-04.jpg'

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  robots: LINK_ONLY_ROBOTS,
  openGraph: { title: TITLE, description: DESCRIPTION, url: '/build/governance/coo/job-description', type: 'article', siteName: 'Frequency', images: [IMAGE] },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION },
  referrer: 'strict-origin-when-cross-origin',
}

export const viewport: Viewport = { themeColor: '#0A0612', colorScheme: 'dark' } // token-ok: browser chrome colour is a meta tag value, it cannot read a CSS variable

// Per viewer: every /build page sits behind the library gate (LIVE-3691, app/(brief)/build/_library/gate.tsx).
export const dynamic = 'force-dynamic'

export default async function BuildCooJobPage() {
  const locked = await buildGate('coo-job')
  if (locked) return locked
  return (
    <>
      <GovernanceDoc html={COO_JOB_HTML} />
      <PrivatePageTracker page="/build/governance/coo/job-description" />
    </>
  )
}
