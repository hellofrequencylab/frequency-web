// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ remove: vi.fn(), copy: vi.fn(), push: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: h.push }) }))
vi.mock('../../shop-actions', () => ({ deleteSpaceProductAction: h.remove, duplicateSpaceProductAction: h.copy }))

import { ItemMoreMenu } from './item-more-menu'

let root: Root
let box: HTMLDivElement
const press = (name: string) =>
  act(async () => [...box.querySelectorAll('button')].find((b) => b.textContent?.trim() === name)!.click())
beforeEach(async () => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  for (const f of [h.remove, h.copy, h.push]) f.mockReset()
  box = document.createElement('div')
  root = createRoot(box)
  await act(async () => root.render(<ItemMoreMenu slug="s" id="p1" viewHref={null} />))
})
afterEach(() => act(async () => root.unmount()))

describe('the item menu (LIVE-4833)', () => {
  it('stays and says why when a delete is refused', async () => {
    h.remove.mockResolvedValue({ error: 'That item could not be deleted. Hide it from the Shop instead.' })
    await press('Delete')
    await press('Delete')
    expect(box.querySelector('[role=alert]')?.textContent).toContain('could not be deleted')
    expect(h.push).not.toHaveBeenCalled()
  })

  it('goes back to the Shop once it is gone', async () => {
    h.remove.mockResolvedValue({ ok: true })
    await press('Delete')
    await press('Delete')
    expect(h.push).toHaveBeenCalledWith('/spaces/s/settings/shop')
  })

  it('says so when a copy is refused', async () => {
    h.copy.mockResolvedValue(null)
    await press('Duplicate')
    expect(box.querySelector('[role=alert]')?.textContent).toContain('could not be copied')
    expect(h.push).not.toHaveBeenCalled()
  })
})
