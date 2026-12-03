// /start-a-series, the page body (LIVE-3003): the Start a Series builder, the questions people ask, and the page's one
// paid step. Kit sections only, tokens only. The route file loads who is signed in and renders this.
//
// The host funnel (owner 2026-12-02): a weekly class or circle, typed signed out, live at sign-in on a Space made
// quietly behind it. Launch Your Business is offered after (the finished card's NextSteps), never asked for. No price
// is typed here: the cost answer reads openSpaceLine and /pricing reads the catalog.
import { NextSteps } from './next-steps'
import type { StudioDone } from './feature-studio'
import { PaidStep } from './paid-step'
import { Questions, type FaqItem } from './sections'
import { StartASeriesStudio } from './start-a-series-studio'
import { openSpaceLine } from '@/lib/core/launch-dates'

/** A function, so the cost answer reads the beta date when the page renders, not when the module loads. */
const faq = (): readonly FaqItem[] => [
  { q: 'How does it repeat?', a: 'Every week on the day you pick, at the same time, with no end date. Each week shows on your Space’s calendar. Change the time or end it whenever you like.' },
  { q: 'Why is there a Space?', a: 'A series lives on a Space: a home for what you run, with its own page and the people who come. No Space yet? We make one with your series’ name. Rename it any time.' },
  { q: 'Does it cost anything?', a: `Joining is free. ${openSpaceLine()} Selling tickets, sessions or memberships starts at Business, and the pricing page has the details.` },
  { q: 'What happens when I finish?', a: 'You sign in with Google or your email and your series is posted. Share the link. Want a website and bookings too? Launch Your Business is there whenever you are ready.' },
  { q: 'Can I come back later?', a: 'Yes. What you type stays in this browser until you finish, so you can close the tab and pick it up again.' },
]

export function StartASeriesPage({ signedIn, done, error }: { signedIn: boolean; done: StudioDone | null; error: 'save' | 'draft' | null }) {
  return (
    <>
      <StartASeriesStudio signedIn={signedIn} done={done} error={error} next={<NextSteps done="series" outHref="/" />} />
      <Questions id="fb-series-faq" items={faq()} />
      <PaidStep id="fb-series-paid" title={<>Ready to sell sessions? <em className="fq-iri-text">Go Business.</em></>} freeHref="#get-started" freeLabel="Or start your series free, above" />
    </>
  )
}
