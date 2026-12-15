// /launch-your-website, the page body (LIVE-2483): the website builder, the questions people ask, and the page's one
// paid step. Kit sections only, tokens only. The route file loads who is signed in and renders this.
//
// THE STRIP-DOWN (owner 2026-12-02, LIVE-2802): less copy, more space, one paid step at the end, creators and hosts
// first. The four-card "What you get" grid and the builder ladder (a row of links to the other builders) are cut;
// the finished build still offers the next builders (NextSteps). The closer is Founding Year pricing, with free as a
// quiet link back to the builder. No price is typed here: /pricing reads the catalog.
import { LaunchYourWebsiteStudio } from './launch-your-website-studio'
import { NextSteps } from './next-steps'
import type { StudioDone } from './feature-studio'
import { PaidStep } from './paid-step'
import { Questions, type FaqItem } from './sections'
import { openSpaceLine } from '@/lib/core/launch-dates'
import type { FeatureDraft } from '@/lib/feature-builder/draft'

/** A function, so the cost answer reads the beta date when the page renders, not when the module loads. */
const faq = (): readonly FaqItem[] => [
  { q: 'Do I need a Space first?', a: 'No. A website lives on a Space, so if you do not have one we make it with the name you type. If you do, it goes on your newest Space.' },
  // Read, never typed (LIVE-2903; owner ruling 2026-12-14, LIVE-3812): the home page is free, more pages are Business.
  { q: 'Does it cost anything?', a: `Your website's home page is free, and its frequencylocal.com address costs nothing extra. More pages come with Business. ${openSpaceLine()} Selling tickets, sessions or memberships from it starts at Business.` },
  { q: 'I already have a website on Frequency. Will this replace it?', a: 'No. Your pages stay as they are. The look you pick and your new headline go on top, and you can change both back in the editor.' },
  { q: 'Can I come back later?', a: 'Yes. What you type stays in this browser until you finish, so you can close the tab and pick it up again.' },
]

export function LaunchYourWebsitePage({ signedIn, done, error, spaceName, seed }: { signedIn: boolean; done: StudioDone | null; error: 'save' | 'draft' | null; spaceName?: string; seed?: Partial<FeatureDraft> }) {
  return (
    <>
      <LaunchYourWebsiteStudio signedIn={signedIn} done={done} error={error} spaceName={spaceName} seed={seed} next={<NextSteps done="website" outHref="/" />} />
      <Questions id="fb-site-faq" items={faq()} />
      <PaidStep id="fb-site-paid" title={<>Let people book you <em className="fq-iri-text">from your site.</em></>} freeHref="#get-started" freeLabel="Or launch your website free, above" />
    </>
  )
}
