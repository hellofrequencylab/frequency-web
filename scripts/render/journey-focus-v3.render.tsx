// FIXTURE RENDER: the rebuilt Focus view (JRN-037, JOURNEY_V3) on The Business of Community 101's real
// lesson copy, written to $RENDER_OUT/journey-focus-v3-<lesson>-<done>.html. RENDER_LESSON picks the step
// (0-based, default 0); RENDER_DONE marks that many steps done (lesson 0 with RENDER_DONE=1 shows the done
// StepBar). Run steps as in contacts.render.tsx. The shell header and rails are not drawn here.
import { createElement } from 'react'
import { it, vi } from 'vitest'
import { bocFixture, writePage } from './journey-fixture'

vi.mock('next/link', () => ({ default: (p: Record<string, unknown>) => createElement('a', { href: p.href as string, className: p.className as string }, p.children as never) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push() {}, replace() {}, refresh() {} }), usePathname: () => '/journeys/x/play', useSearchParams: () => new URLSearchParams() }))
vi.mock('@/components/on-air/mindless', () => ({ useMindless: () => ({ open() {} }) }))
vi.mock('@/app/(main)/journeys/[slug]/learn/actions', () => ({ completeJourneyLessonAction: async () => ({}), uncompleteJourneyLessonAction: async () => ({}) }))
vi.mock('@/app/(main)/journeys/[slug]/play/task-actions', () => ({ reportUnclearStepAction: async () => ({}) }))
vi.mock('@/app/(main)/practices/actions', () => ({ logPracticeAction: async () => ({}) }))

it('renders the rebuilt focus view', async () => {
  const done = Number(process.env.RENDER_DONE ?? 0)
  const at = Number(process.env.RENDER_LESSON ?? 0)
  const f = await bocFixture(done)
  const { LessonProse } = await import('@/components/journey/v2/learn/lesson-prose')
  const bodyById = Object.fromEntries(Object.entries(f.lessonsById).map(([id, l]) => [id, createElement(LessonProse, null, (l as { body: string }).body)]))
  const { FocusPlayer } = await import('@/components/journey/v3/focus/focus-player')
  // RENDER_KIND=practice draws the step as a timer practice (PracticeCard); RENDER_KIND=check as a question.
  const kind = process.env.RENDER_KIND ?? ''
  const id = f.order[at]
  const extra: Record<string, unknown> = {}
  if (kind === 'practice') {
    extra.practiceIdByLesson = { [id]: 'p1' }
    extra.usesTimerByLesson = { [id]: true }
    extra.practiceMetaByLesson = { [id]: { minutes: 10, cadence: 'daily', zaps: 10, summary: 'Sit somewhere you can come back to tomorrow. Breathe in for four, out for six.' } }
    extra.partialByPractice = process.env.RENDER_PARTIAL ? { p1: { bankedSec: 216, targetSec: 600 } } : {}
  }
  const lessonsById = kind === 'check'
    ? { ...f.lessonsById, [id]: { ...(f.lessonsById as Record<string, object>)[id], type: 'check', check: { question: 'What makes a practice stick?', options: ['Doing it at the same time and place', 'Doing it for an hour at a time'], answer: 0, explanation: 'A fixed cue does the remembering for you.', reasons: [null, 'Long sits are hard to repeat. Short and daily wins.'] } } }
    : f.lessonsById
  if (process.env.RENDER_ORDER) extra.stepOrder = 'in_order'
  const el = createElement(FocusPlayer, { slug: 'x', title: f.plan.title, tree: f.tree, lessonsById, bodyById, phaseFocusById: f.phaseFocusById, initialLessonId: id, ...extra } as never)
  await writePage(`journey-focus-v3-${at}-${done}${kind ? `-${kind}` : ''}${process.env.RENDER_PARTIAL ? '-partial' : ''}${process.env.RENDER_ORDER ? '-order' : ''}`, el)
})
