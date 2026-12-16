import type { Metadata } from 'next'
import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import { FocusTemplate } from '@/components/templates'
import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { resolveSpaceManageAccess } from '@/lib/spaces/entitlements'
import { readProfileData } from '@/lib/spaces/profile-data'
import { readMegaTheme } from '@/lib/theme/mega-theme'
import { WIZARD_THEMES } from '@/lib/spaces/create-wizard'
import { WALKTHROUGH_OPTIONS } from '@/lib/events/creator-call'
import { FOUNDER_DEFAULT_THEME, founderThemeSuggestions, readFounderPayFirst } from '@/lib/founder/pay-first'
import { WalkthroughBooking } from '@/components/frequency/site/pages/funnel/frequency-walkthrough'
import { FounderSetupForm } from '@/components/founder/founder-setup-form'

// THE WELCOME STEP AFTER PAYING (LIVE-4210, owner card 2026-12-16 "Pay first, hide the free card"). It leads with the
// 15-minute setup call, booked right here on the walkthrough calendar, because the Founding Year promises we set the
// Space up with them. Under it, everything is optional: a business name, what they offer, and a look (the theme the
// Space wears plus three suggestions for their kind of work, with the one-button theme upsell slot under the pick).
//
// SECURITY: owner / admin / editor only (resolveSpaceManageAccess), notFound() otherwise, the same gate as the setup
// walk. saveFounderSetup re-checks the admin seat on its own, so this gate is UX and the action stays the authority.

export const metadata: Metadata = {
  title: 'Welcome, Founder',
  robots: { index: false, follow: false },
}

export const dynamic = 'force-dynamic'

export default async function FounderWelcomePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const caller = await getCallerProfile()
  const space = await getVisibleSpaceBySlug(slug, caller?.id ?? null)
  if (!space) notFound()
  const { canManage } = await resolveSpaceManageAccess(space, caller?.id ?? null, caller?.webRole)
  if (!canManage) notFound()

  const marker = readFounderPayFirst(space.preferences)
  const named = marker ? marker.setupDone : true
  const offer = space.tagline ?? ''
  const current = readMegaTheme(space.preferences).theme ?? FOUNDER_DEFAULT_THEME
  const ids = [current, ...founderThemeSuggestions(offer || readProfileData(space.preferences).about)].filter((id, i, all) => all.indexOf(id) === i)
  const themes = ids.flatMap((id) => WIZARD_THEMES.filter((t) => t.id === id)).slice(0, 4)

  return (
    <FocusTemplate eyebrow="Founding Year" title="Welcome, Founder." description="Book your 15-minute setup call. We build your Space with you on it." width="xl">
      <section aria-labelledby="setup-call" className="grid gap-3">
        <h2 id="setup-call" className="text-h3 font-bold text-text">
          1. Book your setup call
        </h2>
        <Suspense fallback={<p className="text-body-sm text-muted">Loading open times…</p>}>
          <WalkthroughBooking startsAt={null} option={WALKTHROUGH_OPTIONS[0]} />
        </Suspense>
      </section>
      <section aria-labelledby="before-call" className="mt-10 grid gap-3">
        <h2 id="before-call" className="text-h3 font-bold text-text">
          2. Before the call, if you like
        </h2>
        <p className="text-body-sm text-muted">All optional. We can do every bit of this together on the call.</p>
        <FounderSetupForm
          spaceId={space.id}
          slug={space.slug}
          initialName={named ? (space.brandName ?? space.name) : ''}
          initialOffer={offer}
          currentTheme={current}
          themes={themes}
        />
      </section>
    </FocusTemplate>
  )
}
