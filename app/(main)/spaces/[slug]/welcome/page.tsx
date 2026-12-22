import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import { Check } from 'lucide-react'
import { FocusTemplate } from '@/components/templates'
import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { resolveSpaceManageAccess } from '@/lib/spaces/entitlements'
import { WALKTHROUGH_OPTIONS } from '@/lib/events/creator-call'
import { FOUNDING_YEAR, FOUNDING_YEAR_REFUND_LINE } from '@/lib/billing/founding-year'
import { bocBonusStage } from '@/lib/courses/boc-offer'
import { readFounderPayFirst } from '@/lib/founder/pay-first'
import { WalkthroughBooking } from '@/components/frequency/site/pages/funnel/frequency-walkthrough'

// THE WELCOME STEP AFTER PAYING (LIVE-4210, simplified by LIVE-4251). Owner 2026-12-16 21:31Z, screenshot of this page:
// "This is too much. We don't need someone picking a theme here. Make this an easy booking page with some about info."
// So it is one thing: book the 15-minute setup call on the walkthrough calendar. Under the calendar, a short "what
// happens on the call" and what the Founding Year includes. No name, offer or theme fields: the call does all of that.
//
// SECURITY: owner / admin / editor only (resolveSpaceManageAccess), notFound() otherwise, the same gate as the setup walk.

export const metadata: Metadata = {
  title: 'Welcome, Founder',
  robots: { index: false, follow: false },
}

export const dynamic = 'force-dynamic'

const ON_THE_CALL = [
  'You tell us about your work and the people you serve.',
  'We set up your Space together: the name, what you offer, the look, and your first event or booking.',
  'You leave with a page that is ready to share.',
] as const

export default async function FounderWelcomePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const caller = await getCallerProfile()
  const space = await getVisibleSpaceBySlug(slug, caller?.id ?? null)
  if (!space) notFound()
  const { canManage } = await resolveSpaceManageAccess(space, caller?.id ?? null, caller?.webRole)
  if (!canManage) notFound()

  const marker = readFounderPayFirst(space.preferences)
  const label = marker?.plan === 'collective' ? 'Collective' : 'Business'
  const stage = bocBonusStage()
  const included =
    marker?.period === 'month'
      ? [`${label} is free until ${FOUNDING_YEAR.yearStartsLabel}. Your card is not charged before then.`, 'Setup on this call, with us.']
      : [
          `${label} from ${FOUNDING_YEAR.yearStartsLabel} to ${FOUNDING_YEAR.yearEndsLabel}. Free until then.`,
          ...(stage === 'live'
            ? ['The Business of Community course, live from February 4.']
            : stage === 'recordings'
              ? ['The Business of Community recordings and a seat in the next live run.']
              : []),
          `No finder’s fee on any sale through ${FOUNDING_YEAR.yearEndsLabel}.`,
          `${FOUNDING_YEAR_REFUND_LINE}.`,
        ]

  return (
    <FocusTemplate eyebrow="Founding Year" title="Welcome, Founder." description="You’re in. Pick a time for your 15-minute setup call and we’ll build your Space with you." width="xl">
      <section aria-label="Book your setup call">
        <Suspense fallback={<p className="text-body-sm text-muted">Loading open times…</p>}>
          <WalkthroughBooking startsAt={null} option={WALKTHROUGH_OPTIONS[0]} />
        </Suspense>
      </section>
      <div className="mt-10 grid gap-6 md:grid-cols-2">
        <section aria-labelledby="on-the-call" className="rounded-card border border-border bg-surface p-6">
          <h2 id="on-the-call" className="text-card-title font-bold text-text">What happens on the call</h2>
          <ol className="mt-3 grid gap-3">
            {ON_THE_CALL.map((line, i) => (
              <li key={line} className="flex gap-3 text-body-sm text-text">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-pill bg-primary-bg text-meta font-bold text-primary-strong">{i + 1}</span>
                <span>{line}</span>
              </li>
            ))}
          </ol>
        </section>
        <section aria-labelledby="your-year" className="rounded-card border border-border bg-surface p-6">
          <h2 id="your-year" className="text-card-title font-bold text-text">Your Founding Year</h2>
          <ul className="mt-3 grid gap-3">
            {included.map((line) => (
              <li key={line} className="flex gap-2.5 text-body-sm text-text">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary-strong" aria-hidden />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <p className="mt-6 text-body-sm text-muted">
        A receipt is in your email. Want to look around first?{' '}
        <Link href={`/spaces/${space.slug}`} className="font-semibold text-primary-strong underline underline-offset-2">
          Open your Space
        </Link>
      </p>
    </FocusTemplate>
  )
}
