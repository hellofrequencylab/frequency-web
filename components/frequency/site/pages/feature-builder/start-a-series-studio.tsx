'use client'

// /start-a-series, the builder (LIVE-3003, owner 2026-12-02). A weekly class or circle in three quick steps: what it is
// and where, the day and time, and one line. At the finish it is posted through createEvent as a weekly series with no
// end (the same repeat rule the event form writes), starting on the next date that day falls on, on the person's
// Space, made quietly behind it when they have none. Four minutes on the clock. Post Your Event is the one-off twin.
import type { ReactNode } from 'react'
import { nextSeriesStart, type FeatureDraft } from '@/lib/feature-builder/draft'
import { EventCardPreview } from './event-card-preview'
import { FeatureStudio, type StudioDone, type StudioStep } from './feature-studio'

/** The page's promise as one sentence (lib/seo/frequency-pages.ts pins it as the headline). */
const START_SERIES_H1 = 'Your weekly class, on the calendar in 4 minutes.'
const START_SERIES_SUB = 'For teachers, healers and hosts in North County. Same class or circle every week? Set it once and it shows up every week, with one link for all of it.'

const DAYS = [
  { value: 'MO', label: 'Monday' },
  { value: 'TU', label: 'Tuesday' },
  { value: 'WE', label: 'Wednesday' },
  { value: 'TH', label: 'Thursday' },
  { value: 'FR', label: 'Friday' },
  { value: 'SA', label: 'Saturday' },
  { value: 'SU', label: 'Sunday' },
] as const

const STEPS: readonly StudioStep[] = [
  {
    id: 'what',
    label: 'What',
    title: <>What do you <em>run?</em></>,
    sub: 'The name people know it by, and where it meets.',
    fields: [
      { key: 'title', label: 'Name', placeholder: 'Tuesday sunrise yoga' },
      { key: 'place', label: 'Where', hint: '(an address, a venue, or Online)', placeholder: 'Swami’s Beach, Encinitas', examples: ['Online'] },
    ],
  },
  {
    id: 'when',
    label: 'When',
    title: <>Which day, and <em>what time?</em></>,
    sub: 'Every week, Pacific time. Change it or end it any time.',
    fields: [
      { key: 'day', label: 'Every', kind: 'choice', options: DAYS },
      { key: 'time', label: 'Start time', kind: 'time' },
    ],
  },
  {
    id: 'line',
    label: 'Line',
    title: <>Say what it&apos;s like in <em>one line.</em></>,
    sub: 'It sits under the name on your series page. You can skip it.',
    fields: [{
      key: 'line',
      label: 'One line',
      kind: 'textarea',
      rows: 2,
      placeholder: 'Gentle flow as the sun comes up. All levels, bring a mat.',
      examples: ['All levels welcome.', 'Drop in any week.', 'A small circle that meets every week.'],
    }],
  },
]

function SeriesPreview({ draft }: { draft: FeatureDraft }) {
  const day = draft.day ?? ''
  const time = draft.time ?? ''
  // The first date is only worked out once a day is picked (a choice, after the page has loaded), so the server and
  // the browser never disagree about today.
  const next = day ? nextSeriesStart(day, time || '23:59', new Date()) : null
  return <EventCardPreview title={draft.title ?? ''} place={draft.place ?? ''} line={draft.line ?? ''} time={time} date={next ? next.slice(0, 10) : null} repeatDay={day} />
}

export function StartASeriesStudio({ signedIn, done, error, next }: { signedIn: boolean; done: StudioDone | null; error: 'save' | 'draft' | null; next: ReactNode }) {
  return (
    <FeatureStudio
      feature="series"
      steps={STEPS}
      copy={{
        headline: START_SERIES_H1.replace(/ in 4 minutes\.$/, ''),
        sub: START_SERIES_SUB,
        publishLabel: 'Start my series',
        claimLine: 'Sign in with Google or your email and your series goes live straight away. No Space yet? We set one up to hold it.',
      }}
      signedIn={signedIn}
      done={done}
      error={error}
      preview={(d) => <SeriesPreview draft={d} />}
      next={next}
    />
  )
}
