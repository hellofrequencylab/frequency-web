import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { JSDOM } from 'jsdom'
import { buildGate } from '../_library/gate'
import { readProposal, type Proposal } from './proposal'
import FoundingPage, { dynamic, metadata } from './page'

vi.mock('server-only', () => ({}))
vi.mock('../_library/gate', () => ({ buildGate: vi.fn() }))
vi.mock('./proposal', () => ({ readProposal: vi.fn() }))
vi.mock('../_library/library-chrome', () => ({
  BuildShell: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
  BuildPanel: ({ title }: { title: string }) => <h1>{title}</h1>,
}))
vi.mock('@/components/frequency/site/shell/private-page-tracker', () => ({ PrivatePageTracker: () => null }))

// Synthetic words only: the real draft lives in platform_settings, not in this public repository.
const card = (n: number) => ({ eyebrow: 'E' + n, title: 'T' + n, body: 'B' + n })
const q = { title: 'Q', copy: ['A'], links: [] }
const plan: Proposal = {
  intro: ['i'], basics: [card(1), card(2), card(3)], invite: ['v'], steps: [card(4)],
  board: { copy: ['c'], seats: [card(1), card(2), card(3), card(4), card(5)], guard: ['g'] },
  money: ['m'], moneyNote: 'n', launch: ['l'], timeline: [card(6)], note: 'x', faqs: [q], team: [q],
  model: { unit: 25, months: 3, split: [25, 40, 25, 10], examples: [[100, 20, 40], [100, 20, 60], [10, 20, 40]] },
}

describe('The Fifth Seat page', () => {
  it('stays behind its own invite gate', async () => {
    vi.mocked(buildGate).mockResolvedValueOnce('locked')
    expect(await FoundingPage()).toBe('locked')
    expect(buildGate).toHaveBeenLastCalledWith('founding')
    expect(readProposal).not.toHaveBeenCalled()
  })

  it('opens with the question, then breaks the program down in order', async () => {
    vi.mocked(buildGate).mockResolvedValueOnce(null)
    vi.mocked(readProposal).mockResolvedValueOnce(plan)
    const { document } = new JSDOM(renderToStaticMarkup(await FoundingPage())).window
    expect(document.querySelector('h1')?.textContent).toBe('What if we owned Frequency together?')
    expect(Array.from(document.querySelectorAll('article > section'), (s) => s.id))
      .toEqual(['how', 'first-500', 'board', 'money', 'launch', 'questions'])
    const seats = document.querySelectorAll('.fp-board li')
    expect(seats).toHaveLength(5)
    expect(document.querySelectorAll('.fp-board li[data-fifth]')).toHaveLength(1)
    expect(seats[4].hasAttribute('data-fifth')).toBe(true)
    expect(document.querySelector('#how h2')?.textContent).toBe('One seat. $25. One vote.')
    expect(document.querySelector('a[download]')).toBeNull()
  })

  it('shows no draft when the stored words do not load', async () => {
    vi.mocked(buildGate).mockResolvedValueOnce(null)
    vi.mocked(readProposal).mockResolvedValueOnce(null)
    const html = renderToStaticMarkup(await FoundingPage())
    expect(html).toContain('Plan unavailable')
  })

  it('is unindexed, rendered per visitor and previews neutrally', () => {
    expect(dynamic).toBe('force-dynamic')
    expect(metadata.robots).toMatchObject({ index: false, follow: false })
    expect(JSON.stringify(metadata)).not.toMatch(/seatholder|Commons|Council|[$%]/i)
  })
})
