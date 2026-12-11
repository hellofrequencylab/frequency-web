'use client'

// /post-your-event, the builder (LIVE-3003, owner 2026-12-02). One event in three quick steps: what it is and where,
// a save (their email, so the draft is kept and they can post now or later), when, and one line. At the finish it is posted through createEvent on the person's Space, made quietly behind it
// when they have none, so first outreach to a local host ends on a real event page they can share. Three minutes on
// the clock. Start a Series is the weekly twin; Launch Your Business is offered after, never asked for.
import type { ReactNode } from 'react'
import type { FeatureDraft } from '@/lib/feature-builder/draft'
import { EventPagePreview } from './event-page-preview'
import { EVENT_COVER_OPTIONS } from '@/lib/feature-builder/covers'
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
      { key: 'place', label: 'Where', hint: '(search a venue or address, or pick Online)', kind: 'venue', placeholder: 'Moonlight Beach, Encinitas', examples: ['Online'] },
    ],
  },
  {
    // Owner 2026-12-10: "Make sure they know they can save their event draft / post later. Don't let them bounce
    // without getting their email." Second, once they have something worth keeping; members skip it.
    id: 'save',
    label: 'Save',
    title: <>Save your <em>draft.</em></>,
    sub: 'Add your email and your event is saved. Post it in a minute, or finish later from the link we send you.',
    fields: [],
    save: true,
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
    label: 'Details',
    title: <>Show what it&apos;s <em>like.</em></>,
    sub: 'One line and a cover photo for your event page. Skip either one.',
    fields: [{
      key: 'line',
      label: 'One line',
      kind: 'textarea',
      rows: 2,
      placeholder: 'Bowls, blankets and a slow hour by the water. All welcome.',
      examples: ['All levels welcome. Bring a mat.', 'Come early for tea.', 'Kids welcome.'],
    }, {
      key: 'cover',
      label: 'Cover photo',
      hint: '(Dinner if you skip; add your own after you post)',
      kind: 'choice',
      options: EVENT_COVER_OPTIONS,
    }],
  },
]

export function PostYourEventStudio({ signedIn, done, error, next, seed }: { signedIn: boolean; done: StudioDone | null; error: 'save' | 'draft' | null; next: ReactNode; seed?: Partial<FeatureDraft> }) {
  return (
    <FeatureStudio
      feature="event"
      steps={STEPS}
      copy={{
        headline: POST_EVENT_H1.replace(/ in 3 minutes\.$/, ''),
        sub: POST_EVENT_SUB,
        publishLabel: 'Post my event',
        claimLine: 'Sign in with Google or your email and your event goes live straight away. No Space yet? We set one up to hold it.',
        saveLine: 'Save a draft, post later',
        altDoor: { lead: 'Running classes, sessions or a weekly circle?', label: 'Make a Space for all of it', href: '/create-a-space' },
      }}
      signedIn={signedIn}
      done={done}
      error={error}
      preview={(d: FeatureDraft) => <EventPagePreview title={d.title ?? ''} place={d.place ?? ''} line={d.line ?? ''} time={d.time ?? ''} date={d.date || null} cover={d.cover} />}
      next={next}
      seed={seed}
    />
  )
}
