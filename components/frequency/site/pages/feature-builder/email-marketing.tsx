// /email-marketing, the page body (LIVE-2483): the first-email builder, the questions people ask, and the page's one
// paid step. Kit sections only, tokens only. The route file loads who is signed in and renders this.
//
// THE STRIP-DOWN (owner 2026-12-02, LIVE-2804): less copy, more space, one paid step at the end, creators and hosts
// first. The four-card "What you get" grid and the builder ladder (a row of links to the other builders) are cut;
// the finished build still offers the next builders (NextSteps). The closer is Founding Year pricing, with free as a
// quiet link back to the builder. No price is typed here: /pricing reads the catalog.
import { EmailMarketingStudio } from './email-marketing-studio'
import { NextSteps } from './next-steps'
import type { StudioDone } from './feature-studio'
import { PaidStep } from './paid-step'
import { Questions, type FaqItem } from './sections'
import { openSpaceLine } from '@/lib/core/launch-dates'
import { PLACEHOLDER_METER_LIMITS } from '@/lib/pricing/meter-limits'
import type { FeatureDraft } from '@/lib/feature-builder/draft'

// The emails a month a Space sends on Crew, from the one Space meter. Read here rather than imported from the
// studio, because a constant exported from a 'use client' module reaches a server component as a reference.
const CREW_EMAILS_A_MONTH = PLACEHOLDER_METER_LIMITS.space_campaigns_month.free

/** A function, so the cost answer reads the beta date when the page renders, not when the module loads. */
const faq = (): readonly FaqItem[] => [
  { q: 'Who does it go to?', a: 'The people on your Space’s list: members, people who came to your classes or events, and anyone you add. No Space yet? We make one with the name you type.' },
  { q: 'Does it send right away?', a: 'No. It waits as a draft in your Space’s Marketing tab. You check it and send it yourself.' },
  // Read, never typed (LIVE-2903): the allowance is the Space meter, the date is BETA_ENDS_DAY_LABEL.
  { q: 'Does it cost anything?', a: `Email comes with Crew, up to ${CREW_EMAILS_A_MONTH} emails a month, and Business sends more. ${openSpaceLine()}` },
  { q: 'Can I come back later?', a: 'Yes. What you type stays in this browser until you finish, so you can close the tab and pick it up again.' },
]

export function EmailMarketingPage({ signedIn, done, error, spaceName, seed }: { signedIn: boolean; done: StudioDone | null; error: 'save' | 'draft' | null; spaceName?: string; seed?: Partial<FeatureDraft> }) {
  return (
    <>
      <EmailMarketingStudio signedIn={signedIn} done={done} error={error} spaceName={spaceName} seed={seed} next={<NextSteps done="email" outHref="/" />} />
      <Questions id="fb-mail-faq" items={faq()} />
      <PaidStep id="fb-mail-paid" title={<>Bring them back. <em className="fq-iri-text">Get paid when they come.</em></>} freeHref="#get-started" freeLabel="Or write your first email free, above" />
    </>
  )
}
