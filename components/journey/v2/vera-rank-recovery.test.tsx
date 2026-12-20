// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const actions = vi.hoisted(() => ({ refresh: vi.fn(), submit: vi.fn(), publish: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: actions.refresh }) }))
vi.mock('@/app/(main)/journeys/actions', () => ({
  submitJourneyForReview: actions.submit, setJourneyVisibility: actions.publish,
}))
vi.mock('@/components/ui/image-upload', () => ({ ImageUpload: () => null }))
vi.mock('@/components/ui/header-image-field', () => ({ HeaderImageField: () => null }))
vi.mock('./journey-event-link', () => ({ JourneyEventLink: () => null }))
import { useJourneyPublishing, VeraRankPanel } from './journey-settings'

const approved = { status: 'approved' as const, score: 81, feedback: ['Old approval'], reviewedAt: 'now' }
function Settings() {
  const state = useJourneyPublishing({
    planId: 'j', initialVisibility: 'public', initialStatus: 'approved', initialReview: approved,
  })
  return <>
    <button type="button" onClick={() => state.changeVisibility('private')}>Hide</button>
    <VeraRankPanel review={state.review} reviewing={state.reviewing} error={state.reviewError} onResubmit={state.resubmitForReview} />
  </>
}
let el: HTMLDivElement
let root: Root
const retry = () => el.querySelectorAll('button')[1].click()
beforeEach(() => {
  vi.resetAllMocks()
  el = document.createElement('div')
  root = createRoot(el)
  act(() => root.render(<Settings />))
})
afterEach(() => { act(() => root.unmount()) })

it.each(['refusal', 'exception'])('clears old approval and allows retry after %s', async (mode) => {
  if (mode === 'refusal') actions.submit.mockResolvedValueOnce({ error: 'Review declined' })
  else actions.submit.mockRejectedValueOnce(new Error('private provider error'))
  await act(async () => retry())
  expect(el.textContent).not.toContain('Old approval')
  expect(el.textContent).not.toContain('private provider error')
  expect(el.querySelector('[role=alert]')).toBeTruthy()
  expect(el.textContent).toContain('Retry rank review')
  actions.submit.mockResolvedValueOnce({ data: { review: { ...approved, status: 'rejected', feedback: ['Add context'] } } })
  await act(async () => retry())
  expect(el.textContent).toContain('Add context')
  expect(el.querySelector('[role=alert]')).toBeNull()
})
it('does not restore a late approval after a privacy change', async () => {
  let resolve!: (value: unknown) => void
  actions.submit.mockReturnValueOnce(new Promise(done => { resolve = done }))
  actions.publish.mockResolvedValueOnce({ data: { status: 'draft', review: null } })
  act(() => retry())
  expect(el.textContent).not.toContain('Old approval')
  await act(async () => el.querySelector('button')!.click())
  await act(async () => resolve({ data: { review: approved } }))
  expect(el.textContent).toBe('Hide')
})
