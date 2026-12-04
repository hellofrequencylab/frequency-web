'use client'

// /free-spotlight, the builder (LIVE-2481). A personal Spotlight in three quick steps: what people call you, one line
// about what you do, and the link you want them to tap. It saves onto the person's own profile (the owner's call,
// 2026-11-19: Free Spotlight is personal; a Space is offered next, never required). The clock is three minutes.
import type { ReactNode } from 'react'
import { FeatureStudio, type StudioDone, type StudioStep } from './feature-studio'
import { SpotlightPreview } from './spotlight-preview'
import type { FeatureDraft } from '@/lib/feature-builder/draft'

/** The page's promise as one sentence (lib/seo/frequency-pages.ts pins it as the headline). The H1 draws it as the
 *  lead plus the builder's own "in 3 minutes." clause. */
export const FREE_SPOTLIGHT_H1 = 'Your own page, live in 3 minutes.'
export const FREE_SPOTLIGHT_SUB = 'Five links in your bio and nobody clicks? Teachers, healers and makers in North County: one link with your name, what you do and where to find you. Free.'

const STEPS: readonly StudioStep[] = [
  {
    id: 'name',
    label: 'Name',
    title: <>What do people <em>call you?</em></>,
    sub: 'Your name, or the name you go by.',
    fields: [{ key: 'name', label: 'Your name', placeholder: 'Sam Rivera', autoComplete: 'name' }],
  },
  {
    id: 'line',
    label: 'About',
    title: <>Say what you do in <em>one line.</em></>,
    sub: 'Write it the way you would say it to a friend.',
    fields: [{
      key: 'line',
      label: 'One line about you',
      kind: 'textarea',
      rows: 3,
      placeholder: 'Yoga teacher in Encinitas. Sunrise classes on the beach.',
      examples: ['I teach yoga and run a weekly sunrise class.', 'Ceramic artist. Wheel classes on weekends.', 'Coach for new parents. Free first call.'],
    }],
  },
  {
    id: 'link',
    label: 'Link',
    title: <>Where should people <em>go next?</em></>,
    sub: 'Your booking page, your shop, your Instagram. You can add more links later.',
    fields: [{ key: 'link', label: 'Your main link', hint: '(optional)', kind: 'url', placeholder: 'instagram.com/you', autoComplete: 'url' }],
  },
]

export function FreeSpotlightStudio({ signedIn, done, error, next, seedName, seed }: { signedIn: boolean; done: StudioDone | null; error: 'save' | 'draft' | null; next: ReactNode; seedName?: string; seed?: Partial<FeatureDraft> }) {
  return (
    <FeatureStudio
      feature="spotlight"
      steps={STEPS}
      copy={{
        headline: FREE_SPOTLIGHT_H1.replace(/ in 3 minutes\.$/, ''),
        sub: FREE_SPOTLIGHT_SUB,
        publishLabel: 'Publish my Spotlight',
        claimLine: 'Sign in with Google or your email and your Spotlight goes live straight away. Free, no card.',
      }}
      signedIn={signedIn}
      done={done}
      error={error}
      preview={(d) => <SpotlightPreview name={d.name} line={d.line} link={d.link} />}
      next={next}
      seed={{ ...(seedName ? { name: seedName } : {}), ...seed }}
    />
  )
}
