// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { CrmDeal, CrmStage } from '@/lib/crm/pipeline-core'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }))
import { DealsBoard } from './pipeline-board'

const stages: CrmStage[] = [
  { id: 'new', name: 'New', kind: 'open', sort_order: 0 },
  { id: 'talk', name: 'Talking', kind: 'open', sort_order: 1 },
]
const deal = { id: 'd1', title: 'Retreat', stage_id: 'new', status: 'open', value: 10, currency: 'USD' } as CrmDeal
const move = vi.fn()
let root: Root
beforeEach(async () => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  root = createRoot(document.body.appendChild(document.createElement('div')))
  move.mockReset().mockResolvedValue({ error: 'Someone moved this deal while you had it open.' })
  await act(async () => root.render(<DealsBoard stages={stages} deals={[deal]} moveDeal={move} />))
})
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = '' })

it('sends the stage on screen with a move, and shows why a move was refused', async () => {
  await act(async () => { (document.querySelector('[aria-label="Move to Talking"]') as HTMLButtonElement).click() })
  expect(move).toHaveBeenCalledWith('d1', 'talk', 'new')
  expect(document.body.textContent).toContain('Someone moved this deal')
})
