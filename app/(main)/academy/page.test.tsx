import type { ReactNode } from 'react'
import { renderToReadableStream } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  caller: vi.fn(), progress: vi.fn(), credentials: vi.fn(), training: vi.fn(), crew: vi.fn(),
  evaluate: vi.fn(), courses: vi.fn(), starters: vi.fn(), managed: vi.fn(), selected: vi.fn(), runs: vi.fn(),
}))
vi.mock('next/navigation', () => ({ redirect: (href: string) => { throw new Error(href) } }))
vi.mock('next/link', () => ({ default: 'a' }))
vi.mock('@/components/templates/index-template', () => ({
  IndexTemplate: ({ children, toolbar, action }: { children: ReactNode; toolbar: ReactNode; action: ReactNode }) => (
    <main>{action}{toolbar}{children}</main>
  ),
}))
vi.mock('@/components/ui/button', () => ({ buttonClasses: () => '' }))
vi.mock('@/lib/layout/index-hero', () => ({ resolveIndexHero: () => ({}) }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: m.caller }))
vi.mock('@/lib/journeys/progress', () => ({ getMemberJourneyProgress: m.progress }))
vi.mock('@/lib/courses/library', () => ({ listCourses: m.courses }))
vi.mock('@/lib/courses/credentials', () => ({ listCredentialsFor: m.credentials, levelLabel: () => 'Certified' }))
vi.mock('@/lib/onboarding/training', () => ({ getActiveTraining: m.training }))
vi.mock('@/lib/quest/crew-context', () => ({ getCrewContext: m.crew }))
vi.mock('@/lib/quest/completion', () => ({ evaluateJourneyCompletion: m.evaluate }))
vi.mock('@/lib/spaces/managed', () => ({ listManagedSpaces: m.managed }))
vi.mock('@/lib/circles/store', () => ({ listSpaceCirclesWithRuns: m.runs }))
vi.mock('@/lib/programs/academy', () => ({ academyStarters: m.starters, academySpace: m.selected }))
vi.mock('./adopt-button', () => ({ AdoptButton: () => <button>Open private draft</button> }))

import AcademyPage from './page'
import { courseHref } from '@/lib/courses/tracks'
import { HOUSE_PROGRAMS } from '@/lib/programs/house-programs'

async function render(query: { space?: string; journey?: string } = {}) {
  const page = await AcademyPage({ searchParams: Promise.resolve(query) })
  const stream = await renderToReadableStream(page)
  await stream.allReady
  return new Response(stream).text()
}

beforeEach(() => {
  vi.resetAllMocks()
  m.caller.mockResolvedValue({ id: 'member', community_role: 'member' })
  m.progress.mockResolvedValue([{
    planId: 'mine', slug: 'creator', title: 'Creator Journey', percent: 30,
    nextLesson: { title: 'Second lesson', href: '/journeys/creator/play?lesson=two' },
  }])
  m.courses.mockResolvedValue([
    { slug: 'creator', title: 'Creator Journey' },
    { slug: 'the-business-of-community-101', title: 'Business of Community', free: false },
  ])
  m.credentials.mockResolvedValue([{ id: 'award', planId: 'mine', level: 'certified' }])
  m.training.mockResolvedValue({ title: 'Welcome', completedSteps: [], steps: [{ id: 'first', label: 'Start a practice' }] })
  m.crew.mockResolvedValue({ profileId: 'member', season: { name: 'Winter', season_number: 10 }, finishedCount: 1 })
  m.evaluate.mockResolvedValue({ rankedEligible: true, windowOk: true, distinctDays: 3, daysRequired: 12 })
  m.managed.mockResolvedValue([])
  m.starters.mockResolvedValue([{ slug: 'wildheart', primaryPillar: 'mind' }])
  m.selected.mockResolvedValue(null)
})

describe('Academy server page', () => {
  it('requires a session before reading any member progress', async () => {
    m.caller.mockResolvedValue(null)
    await expect(render()).rejects.toThrow('/sign-in?next=/academy')
    expect(m.progress).not.toHaveBeenCalled()
    expect(m.evaluate).not.toHaveBeenCalled()
  })
  it('uses the same released lesson in both resume and the course shelf, with sales and role gates intact', async () => {
    const html = await render({ journey: 'somebody-elses-plan' })
    expect(m.progress).toHaveBeenCalledWith('member', { activeOnly: false })
    expect(html.split('/journeys/creator/play?lesson=two')).toHaveLength(3)
    expect(html).toContain(courseHref('the-business-of-community-101'))
    expect(html).toContain('/credentials/award')
    expect(html).toContain('Start a practice')
    expect(html).not.toContain('/lead/training-library')
    expect(html).toContain('3 of 12 practice days')
    expect(m.evaluate).toHaveBeenCalledWith('member', 'mine', 10)
    for (const p of HOUSE_PROGRAMS) expect(html).toContain(`/circles/${p.homeCircleSlug}`)
    expect(html).toContain('/circles/starter/wildheart')
    expect(html).not.toContain('Open private draft')
  })
  it('never treats missing evidence as zero, or a failed Space request as a personal adoption', async () => {
    m.evaluate.mockResolvedValue({ rankedEligible: true, evidenceAvailable: false, distinctDays: 0, daysRequired: 12 })
    const html = await render({ space: 'other' })
    expect(html).toContain('Practice data is unavailable')
    expect(html).not.toContain('0 of 12 practice days')
    expect(html).not.toContain('/circles/starter/wildheart')
    expect(html).not.toContain('Open private draft')
    expect(m.runs).not.toHaveBeenCalled()
  })
  it('offers Space adoption, Chapters and only the selected team’s active runs', async () => {
    const space = { id: 's', slug: 'my-studio', name: 'My studio' }
    m.caller.mockResolvedValue({ id: 'member', community_role: 'host' })
    m.managed.mockResolvedValue([space])
    m.selected.mockResolvedValue(space)
    m.runs.mockResolvedValue([
      { id: 'c', space_id: 's', name: 'Local', slug: 'local', status: 'active', run: { journeyTitle: 'Our run' } },
      { id: 'd', space_id: 'other', name: 'Outside', slug: 'other', status: 'active', run: { journeyTitle: 'Private run' } },
    ])
    const html = await render({ space: 'my-studio' })
    expect(html).toContain('/lead/training-library')
    expect(html).toContain('Open private draft')
    expect(html).toContain('/spaces/my-studio/settings/program')
    expect(html).toContain('/spaces/my-studio/manage/circles')
    expect(html).toContain('Our run')
    expect(html).not.toContain('Private run')
  })
})
