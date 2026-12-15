// /start-a-series, the page body (LIVE-3003): the Start a Series builder, the questions people ask, and the page's one
// paid step. Kit sections only, tokens only. The route file loads who is signed in and renders this.
//
// The host funnel (owner 2026-12-02): a weekly class or circle, typed signed out, live at sign-in as their own series
// (LIVE-3949: no Space is made for it). The finished card offers a one-off event and a way out, never a business pitch. No price
// is typed here: posting is always free and /pricing reads the catalog.
import { NextSteps } from './next-steps'
import type { StudioDone } from './feature-studio'
import { PaidStep } from './paid-step'
import { Questions, type FaqItem } from './sections'
import { StartASeriesStudio } from './start-a-series-studio'

/** Posting is always free (owner 2026-12-10), so the cost answer never reads the beta clock. */
const faq = (): readonly FaqItem[] => [
  { q: 'How does it repeat?', a: 'Every week on the day you pick, at the same time, with no end date. Each week gets its own page. Change the time or end it whenever you like.' },
  { q: 'Do I need a Space?', a: 'No. Your series is yours, with a page for every week. If you already run a Space, it goes on that Space’s calendar too.' },
  { q: 'Does it cost anything?', a: 'Posting a series is always free, and so is joining. You only need Business when you sell tickets, sessions or memberships, and the pricing page has the details.' },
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
