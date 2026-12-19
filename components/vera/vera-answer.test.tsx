// @vitest-environment jsdom
import { it, expect, vi, afterEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { VeraAnswer, VeraFeedback } from './vera-answer'

const feedback = vi.hoisted(() => vi.fn())
vi.mock('@/app/onboarding/vera-actions', () => ({ rateVeraReply: feedback }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const host = document.createElement('div')
const root = createRoot(host)
afterEach(() => { act(() => root.render(null)) })

it('turns ordinary same-site destinations into links, leaving unsafe or unknown destinations inert', () => {
  act(() => root.render(<VeraAnswer text={'[See it](/events/sunrise) /help/getting-started/get-help. [Off site](//other.test) https://site.test/events/a /admin /help/../a /support?bad=1'} />))
  expect(Array.from(host.querySelectorAll('a'), a => a.getAttribute('href'))).toEqual(['/events/sunrise','/help/getting-started/get-help'])
})

it('submits a category only, shows failure truthfully, and allows retry', async () => {
  feedback.mockResolvedValueOnce(false).mockResolvedValueOnce(true)
  act(() => root.render(<VeraFeedback topic="event" />))
  const click = async (label: string) => {
    await act(async () => { Array.from(host.querySelectorAll('button')).find(b=>b.textContent===label)!.click() })
  }
  await click('Missed the mark')
  await click('Out of date')
  expect(feedback).toHaveBeenCalledWith('outdated','event')
  expect(host.textContent).toContain('wasn’t saved')
  await click('Try again')
  await click('Helpful')
  expect(host.textContent).toContain('Thanks')
  expect(host.querySelectorAll('button')).toHaveLength(0)
})
