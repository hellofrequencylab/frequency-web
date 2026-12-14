import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { BlockRow } from '@/lib/journeys/tree'
import { CORE_TRACKS, type TrackSlug } from '@/lib/team/onboarding/contract'
import { personProgress, type TeamOnboardingRow, type TrackFacts } from '@/lib/team/onboarding/progress-core'
import { OnboardingCard } from './onboarding-card'
import { OnboardingStuckCard } from './onboarding-stuck-card'

// LIVE-3788: each onboarding state draws what is true, and a button only ever leads to a real task.

const NOW = new Date('2026-12-20T12:00:00Z')
const CORE: TrackSlug[] = [...CORE_TRACKS]
const blocks = (slug: string, n: number): BlockRow[] =>
  Array.from({ length: n }, (_, i) => ({ id: `${slug}-${i + 1}`, parent_id: null, block_type: 'lesson', sort_order: i, title: `Task ${i + 1}`, required: true, est_minutes: null, practice_id: null }))
const track = (slug: TrackSlug, n: number, done: number, enrolled = true): TrackFacts => ({
  slug,
  blocks: blocks(slug, n),
  enrollment: enrolled ? { startedAt: '2026-12-14T12:00:00Z', completedAt: null } : null,
  done: blocks(slug, n).slice(0, done).map((b) => ({ itemId: b.id, at: '2026-12-14T13:00:00Z' })),
})
const card = (facts: TrackFacts[], home = false) => renderToStaticMarkup(<OnboardingCard progress={personProgress(CORE, facts, NOW)} showHomeLink={home} />)

describe('OnboardingCard', () => {
  it('core open: names the track and the next task, with one button into its lesson', () => {
    const html = card([track('team-a-welcome', 3, 1), track('team-b-member', 2, 0), track('team-c-space', 2, 0)])
    expect(html).toContain('A. Welcome and how we work')
    expect(html).toContain('Task 2 of 3')
    expect(html).toContain('href="/journeys/team-a-welcome/play?lesson=team-a-welcome-2"')
    expect(html).toContain('Continue')
    expect(html.match(/class="btn/g)?.length).toBe(1)
  })

  it('says Start before the first check-off', () => {
    expect(card(CORE.map((s) => track(s, 2, 0)))).toContain('Start')
  })

  it.each([
    ['nothing assigned', CORE.map((s) => track(s, 2, 0, false)), 'Your onboarding has not started'],
    ['tasks not loaded', CORE.map((slug): TrackFacts => ({ slug, blocks: null, enrollment: null, done: [] })), 'Your onboarding is being set up'],
    ['all done', CORE.map((s) => track(s, 2, 2)), 'Onboarding done'],
  ])('%s: says so and shows no button', (_name, facts, words) => {
    const html = card(facts)
    expect(html).toContain(words)
    expect(html).not.toContain('class="btn')
    expect(html).not.toContain('/journeys/')
  })

  it('links back to Your onboarding only when placed on another page', () => {
    const facts = CORE.map((s) => track(s, 2, 0))
    expect(card(facts)).not.toContain('href="/team/onboarding"')
    expect(card(facts, true)).toContain('href="/team/onboarding"')
  })
})

describe('OnboardingStuckCard', () => {
  const row = (name: string, facts: TrackFacts[]): TeamOnboardingRow => ({ profileId: name, name, handle: null, avatarUrl: null, progress: personProgress(CORE, facts, NOW) })

  it('lists who is stuck, how long and on what, each row linking to the Janitor page', () => {
    const html = renderToStaticMarkup(<OnboardingStuckCard team={[row('Emily', CORE.map((s) => track(s, 2, 0))), row('Done Dan', CORE.map((s) => track(s, 2, 2)))]} />)
    expect(html).toContain('Emily')
    expect(html).toContain('6 days')
    expect(html).toContain('A. Task 1')
    expect(html).not.toContain('Done Dan')
    expect(html.match(/href="\/admin\/team\/onboarding"/g)?.length).toBe(2)
  })

  it('says plainly when nobody is stuck', () => {
    expect(renderToStaticMarkup(<OnboardingStuckCard team={[row('Done Dan', CORE.map((s) => track(s, 2, 2)))]} />)).toContain('Nobody has an open onboarding task right now.')
  })
})
