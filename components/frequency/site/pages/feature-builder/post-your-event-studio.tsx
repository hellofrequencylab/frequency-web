'use client'

// /post-your-event, the builder (LIVE-3003, owner 2026-12-02). One event in three quick steps: what it is and where,
// when, and one line. At the finish it is posted through createEvent on the person's Space, made quietly behind it
// when they have none, so first outreach to a local host ends on a real event page they can share. Three minutes on
// the clock. Start a Series is the weekly twin; Launch Your Business is offered after, never asked for.
import type { ReactNode } from 'react'
import type { FeatureDraft } from '@/lib/feature-builder/draft'
import { EventCardPreview } from './event-card-preview'
import { FeatureStudio, type StudioDone, type StudioStep } from './feature-studio'

/** The page's promise as one sentence (lib/seo/frequency-pages.ts pins it as the headline). */
const POST_EVENT_H1 = 'Your next event, on the calendar in 3 minutes.'
const POST_EVENT_SUB = 'For teachers, healers and hosts in North County. A sound bath, a workshop, a pop-up? Type it once and send people one link.'

const STEPS: readonly StudioStep[] = [
  {
    id: 'what',
    label: 'What',
    title: <>What are you <em>hosting?</em></>,
    sub: 'The name people see, and where it happens.',
    fields: [
      { key: 'title', label: 'Event name', placeholder: 'Full moon sound bath' },
      { key: 'place', label: 'Where', hint: '(an address, a venue, or Online)', placeholder: 'Moonlight Beach, Encinitas', examples: ['Online'] },
    ],
  },
  {
    id: 'when',
    label: 'When',
    title: <>When is <em>it?</em></>,
    sub: 'Pacific time. You can add an end time later.',
    fields: [
      { key: 'date', label: 'Date', kind: 'date' },
      { key: 'time', label: 'Start time', kind: 'time' },
    ],
  },
  {
    id: 'line',
    label: 'Line',
    title: <>Say what it&apos;s like in <em>one line.</em></>,
    sub: 'It sits under the name on your event page. You can skip it.',
    fields: [{
      key: 'line',
      label: 'One line',
      kind: 'textarea',
      rows: 2,
      placeholder: 'Bowls, blankets and a slow hour by the water. All welcome.',
      examples: ['All levels welcome. Bring a mat.', 'Come early for tea.', 'Kids welcome.'],
    }],
  },
]

export function PostYourEventStudio({ signedIn, done, error, next }: { signedIn: boolean; done: StudioDone | null; error: 'save' | 'draft' | null; next: ReactNode }) {
  return (
    <FeatureStudio
      feature="event"
      steps={STEPS}
      copy={{
        headline: POST_EVENT_H1.replace(/ in 3 minutes\.$/, ''),
        sub: POST_EVENT_SUB,
        publishLabel: 'Post my event',
        claimLine: 'Sign in with Google or your email and your event goes live straight away. No Space yet? We set one up to hold it.',
      }}
      signedIn={signedIn}
      done={done}
      error={error}
      preview={(d: FeatureDraft) => <EventCardPreview title={d.title ?? ''} place={d.place ?? ''} line={d.line ?? ''} time={d.time ?? ''} date={d.date || null} />}
      next={next}
    />
  )
}
