// /create-a-space, the page body (LIVE-2482): the Create a Space builder, the questions people ask, and the page's one
// paid step. Kit sections only, tokens only. The route file loads who is signed in and renders this.
//
// THE STRIP-DOWN (owner 2026-12-02, LIVE-2800): less copy, more space, one paid step at the end, creators and hosts
// first. The four-card "What you get" grid and the builder ladder (a row of links to the other builders) are cut;
// the finished build still offers the next builders (NextSteps). The closer is Founding Year pricing, with free as a
// quiet link back to the builder. No price is typed here: /pricing reads the catalog.
import { CreateASpaceStudio } from './create-a-space-studio'
import { NextSteps } from './next-steps'
import type { StudioDone } from './feature-studio'
import { PaidStep } from './paid-step'
import { Questions, type FaqItem } from './sections'
import { openSpaceLine } from '@/lib/core/launch-dates'
import type { FeatureDraft } from '@/lib/feature-builder/draft'

/** A function, so the cost answer reads the beta date when the page renders, not when the module loads. */
const faq = (): readonly FaqItem[] => [
  { q: 'What is a Space?', a: 'A home for what you run: your classes, sessions, circles or workshops. It has its own page, a calendar and an email list of the people who come.' },
  { q: 'Does it cost anything?', a: `Joining is free. ${openSpaceLine()} Selling tickets, sessions or memberships starts at Business, and the pricing page has the details.` },
  { q: 'What happens when I finish?', a: 'You sign in with Google or your email and your Space is made. Then add your next date and send people the link.' },
  { q: 'Can I come back later?', a: 'Yes. What you type stays in this browser until you finish, so you can close the tab and pick it up again.' },
]

export function CreateASpacePage({ signedIn, done, error, seed }: { signedIn: boolean; done: StudioDone | null; error: 'save' | 'draft' | null; seed?: Partial<FeatureDraft> }) {
  return (
    <>
      <CreateASpaceStudio signedIn={signedIn} done={done} error={error} seed={seed} next={<NextSteps done="space" outHref="/" />} />
      <Questions id="fb-space-faq" items={faq()} />
      <PaidStep id="fb-space-paid" title={<>Ready to take bookings? <em className="fq-iri-text">Go Business.</em></>} freeHref="#get-started" freeLabel="Or open your Space free, above" />
    </>
  )
}
