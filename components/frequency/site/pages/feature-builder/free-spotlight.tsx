// /free-spotlight, the page body (LIVE-2481): the builder hero, the questions people ask, and the page's one paid
// step. Kit sections only (cs-sec from create-space.css, fb- from feature-studio.css), tokens only. The route file
// loads who is signed in and renders this.
//
// THE STRIP-DOWN (owner 2026-12-02, LIVE-2803): less copy, more space, one paid step at the end, creators and hosts
// first. The four-card "What you get" grid and the builder ladder (a row of links to the other builders) are cut;
// the finished build still offers the next builders (NextSteps). The closer is Founding Year pricing, with free as a
// quiet link back to the builder. No price is typed here: /pricing reads the catalog.
import { FreeSpotlightStudio } from './free-spotlight-studio'
import { NextSteps } from './next-steps'
import type { StudioDone } from './feature-studio'
import { PaidStep } from './paid-step'
import { Questions, type FaqItem } from './sections'
import type { FeatureDraft } from '@/lib/feature-builder/draft'

const FAQ: readonly FaqItem[] = [
  { q: 'What is a Spotlight?', a: 'Your own page on Frequency: your name, one line about what you do and the links that matter. Share one address instead of five.' },
  { q: 'Do I need a business?', a: 'No. A Spotlight is for you as a person. If you run classes, sessions or circles later, add a Space and it gets its own Spotlight too.' },
  { q: 'What happens when I finish?', a: 'You sign in with Google or your email, and your Spotlight goes live at frequencylocal.com/spotlight/your-handle.' },
  { q: 'Can I come back later?', a: 'Yes. What you type stays in this browser until you finish, so you can close the tab and pick it up again.' },
]

export function FreeSpotlightPage({ signedIn, done, error, seedName, seed }: { signedIn: boolean; done: StudioDone | null; error: 'save' | 'draft' | null; seedName?: string; seed?: Partial<FeatureDraft> }) {
  return (
    <>
      <FreeSpotlightStudio signedIn={signedIn} done={done} error={error} seedName={seedName} seed={seed} next={<NextSteps done="spotlight" outHref="/" />} />
      <Questions id="fb-faq" items={FAQ} />
      <PaidStep id="fb-paid" title={<>Running classes or sessions? <em className="fq-iri-text">Get paid here.</em></>} freeHref="#get-started" freeLabel="Or build your Spotlight free, above" />
    </>
  )
}
