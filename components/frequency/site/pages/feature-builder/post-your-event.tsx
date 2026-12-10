// /post-your-event, the page body (LIVE-3003): the Post Your Event builder, the questions people ask, and the page's one
// paid step. Kit sections only, tokens only. The route file loads who is signed in and renders this.
//
// The host funnel (owner 2026-12-02): first outreach to local hosts sends them here. They type the event signed out,
// sign in at the end and it goes live; a Space is made quietly behind it. Launch Your Business is offered after (the
// finished card's NextSteps), never asked for. Posting an event is always free (owner 2026-12-10); only selling
// tickets needs Business, and /pricing reads the catalog.
import { NextSteps } from './next-steps'
import type { StudioDone } from './feature-studio'
import { PaidStep } from './paid-step'
import { PostYourEventStudio } from './post-your-event-studio'
import { Questions, type FaqItem } from './sections'
import type { FeatureDraft } from '@/lib/feature-builder/draft'

/** Posting is always free (owner 2026-12-10), so the cost answer never reads the beta clock. */
const faq = (): readonly FaqItem[] => [
  { q: 'Who can see it?', a: 'Anyone with the link. It gets its own page you can share, and it shows on your Space’s calendar.' },
  { q: 'Why is there a Space?', a: 'An event lives on a Space: a home for what you run, with its own page and the people who come. No Space yet? We make one with your event’s name. Rename it any time.' },
  { q: 'Does it cost anything?', a: 'Posting an event is always free, and so is joining. You only need Business when you sell tickets, and the pricing page has the details.' },
  { q: 'What happens when I finish?', a: 'You sign in with Google or your email and your event is posted. Share the link. Want a website and bookings too? Launch Your Business is there whenever you are ready.' },
  { q: 'Can I save it and post later?', a: 'Yes. Add your email on the second step and your draft is saved. We send you a link back to it, so you can post it from any device whenever you are ready. It stays private until you do.' },
]

export function PostYourEventPage({ signedIn, done, error, seed }: { signedIn: boolean; done: StudioDone | null; error: 'save' | 'draft' | null; seed?: Partial<FeatureDraft> }) {
  return (
    <>
      <PostYourEventStudio signedIn={signedIn} done={done} error={error} seed={seed} next={<NextSteps done="event" outHref="/" />} />
      <Questions id="fb-event-faq" items={faq()} />
      <PaidStep id="fb-event-paid" title={<>Selling tickets? <em className="fq-iri-text">Go Business.</em></>} freeHref="#get-started" freeLabel="Or post your event free, above" />
    </>
  )
}
