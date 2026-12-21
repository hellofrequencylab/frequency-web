// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { BoardVote } from './board-vote'

it('requires a separate seatholder vote and the Council’s consent even when every director votes yes', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const node = document.createElement('div')
  const root = createRoot(node)
  try {
    act(() => root.render(<BoardVote />))
    const directors = node.querySelectorAll<HTMLButtonElement>('.seat-directors button')
    const [council, seatholders] = node.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')
    const result = () => node.querySelector('[role=status]')?.textContent
    const vote = (element: HTMLElement) => act(() => element.click())
    // Five directors, named by role. Seatholders elect the fifth.
    expect(Array.from(directors, director => director.getAttribute('aria-label'))).toEqual([
      'Janitor, Product & brand, vote yes', 'COO, Operations, vote yes', 'Council, Mission, vote yes',
      'Council, Leadership, vote yes', 'Seatholders, Fifth director, vote yes',
    ])
    expect(Array.from(node.querySelectorAll('.seat-ballots label'), label => label.textContent))
      .toEqual(['The Council consents', 'Seatholders approve'])
    expect(result()).toContain('4 of 5 in favor · On hold')
    expect(result()).toContain('The proposal still needs a vote of approval by seatholders.')
    vote(directors[4])
    expect(result()).toContain('5 of 5 in favor · On hold')
    vote(seatholders)
    expect(result()).toContain('Passes')
    expect(result()).toContain('The board, the Council and seatholders have all approved this example.')
    vote(council)
    expect(result()).toContain('On hold')
    expect(result()).toContain('The proposal still needs the Council’s consent.')
    vote(directors[0])
    vote(directors[1])
    vote(council)
    expect(result()).toContain('3 of 5 in favor · On hold')
    vote(node.querySelectorAll<HTMLButtonElement>('.seat-question button')[1])
    expect(result()).toContain('3 of 5 in favor · Passes')
    vote(directors[2])
    expect(result()).toContain('2 of 5 in favor · On hold')
    vote(node.querySelector<HTMLButtonElement>('.seat-reset')!)
    expect(result()).toContain('4 of 5 in favor · On hold')
  } finally {
    act(() => root.unmount())
    vi.unstubAllGlobals()
  }
})
