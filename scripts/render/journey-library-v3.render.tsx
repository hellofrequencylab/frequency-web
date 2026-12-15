// FIXTURE RENDER: the rebuilt Library (JRN-040, components/journey/v3/library-body.tsx) in its
// states, written to $RENDER_OUT/journey-library-v3.html. RENDER_STATE picks: many (default),
// filtered, empty, done.
import { createElement } from 'react'
import { it, vi } from 'vitest'
import { writePage } from './journey-fixture'
import type { MemberJourneyProgress } from '@/lib/journeys/progress'
import type { WhatsLeft } from '@/lib/journeys/whats-left'

const week = (phaseIndex: number, total: number, done: number, minutes: number | null = null): WhatsLeft => ({
  phaseId: `w${phaseIndex + 1}`,
  phaseIndex,
  steps: Array.from({ length: total }, (_, i) => ({ id: `s${i}`, title: `Step ${i + 1}`, type: 'lesson' as const, done: i < done, required: true })),
  currentId: done < total ? `s${done}` : null,
  stepsLeft: total - done,
  minutesLeft: minutes,
  weekDone: done >= total,
  journeyDone: false,
})
const j = (o: Partial<MemberJourneyProgress> & { slug: string; title: string }): MemberJourneyProgress => ({
  planId: o.slug, emoji: null, accent: null, percent: 30, phasesComplete: 1, phasesTotal: 4, complete: false,
  nextLesson: { id: 'n', title: 'Exercise · The weekly sit-down', href: '#', type: 'exercise', estMinutes: 10 },
  inCohort: false, coverImage: null, ongoing: false, coverFocus: null, unit: 'week', phasePercents: [], lessonsLeft: 5,
  whatsLeft: week(1, 3, 1), opensAt: null, finishedAt: null, firstStepTitle: 'Open the door',
  ...o,
  stepsTotal: o.stepsTotal ?? 10, stepsDone: o.stepsDone ?? Math.round((o.percent ?? 30) / 10),
})
const PHOTO = `file://${process.cwd()}/public/images/site/nature-viewing-sunset.jpg`
const MANY = [
  j({ slug: 'boc', title: 'The Business of Community 101', coverImage: PHOTO }),
  j({ slug: 'welcome', title: 'Welcome and how we work', phasesTotal: 1, whatsLeft: week(0, 10, 1), nextLesson: { id: 'n', title: 'Why Frequency exists', href: '#' } }),
  j({ slug: 'reset', title: 'The 28-Day Reset', coverImage: PHOTO, whatsLeft: week(1, 7, 2), nextLesson: { id: 'n', title: 'The long exhale', href: '#' } }),
  j({ slug: 'hof', title: 'Hearts on Fire', unit: 'month', phasesTotal: 12, ongoing: true, whatsLeft: week(3, 4, 2), nextLesson: { id: 'n', title: 'Sit with it', href: '#' } }),
  j({ slug: 'wait', title: 'Cold water, a long title that wraps onto a second line and is never cut', whatsLeft: week(2, 3, 0), opensAt: '2027-01-11T08:00:00Z' }),
  j({ slug: 'host', title: 'Hosting and community', percent: 0, whatsLeft: week(0, 3, 0) }),
  j({ slug: 'space', title: 'Running a Space', percent: 0, phasesTotal: 3, whatsLeft: week(0, 4, 0), firstStepTitle: 'Your first page' }),
  j({ slug: 'member', title: 'Frequency as a member', percent: 100, complete: true, nextLesson: null, coverImage: PHOTO, finishedAt: '2026-12-02T20:00:00Z' }),
]
const DONE = [
  j({ slug: 'a', title: 'The Business of Community 101', percent: 100, complete: true, nextLesson: null, coverImage: PHOTO, finishedAt: '2027-01-28T20:00:00Z' }),
  j({ slug: 'b', title: 'Welcome and how we work', percent: 100, complete: true, nextLesson: null, phasesTotal: 1, whatsLeft: { ...week(0, 10, 10), journeyDone: true }, finishedAt: '2027-01-12T20:00:00Z' }),
  j({ slug: 'c', title: 'Frequency as a member', percent: 100, complete: true, nextLesson: null, finishedAt: '2026-12-02T20:00:00Z' }),
]

vi.mock('next/link', () => ({ default: (p: Record<string, unknown>) => createElement('a', { href: p.href as string, className: p.className as string, 'aria-current': p['aria-current'] as never }, p.children as never) }))
vi.mock('@/app/themes/active/kit-members', () => ({}))
vi.mock('@/app/themes/active/members-c', () => ({}))

it('renders the rebuilt Library', async () => {
  const { LibraryBody } = await import('@/components/journey/v3/library-body')
  const state = process.env.RENDER_STATE ?? 'many'
  const journeys = state === 'empty' ? [] : state === 'done' ? DONE : MANY
  await writePage(
    `journey-library-v3${state === 'many' ? '' : `-${state}`}`,
    createElement('div', { style: { width: '100%', maxWidth: Number(process.env.RENDER_MAX ?? 1200), margin: '0 auto' } }, createElement(LibraryBody, { journeys, filter: state === 'filtered' ? 'new' : 'all' })),
  )
})
