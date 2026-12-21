// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { BoardVote } from './board-vote'

it('requires a separate member and Council vote even when every director votes yes', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const node = document.createElement('div')
  const root = createRoot(node)
  try {
    act(() => root.render(<BoardVote />))
    const directors = node.querySelectorAll<HTMLButtonElement>('.seat-directors button')
    const [council, members] = node.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')
    const result = () => node.querySelector('[role=status]')?.textContent
    const vote = (element: HTMLElement) => act(() => element.click())
    expect(result()).toContain('4 of 5 in favor · On hold')
    vote(directors[4])
    expect(result()).toContain('5 of 5 in favor · On hold')
    vote(members)
    expect(result()).toContain('Passes')
    vote(council)
    expect(result()).toContain('On hold')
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
