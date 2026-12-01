// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'

// SCAN-1411 (ADR-2001): the project drawer lists who is working the project; the team that runs it
// adds someone from its own list and takes them off; a reader sees the names without the controls.

const mocks = vi.hoisted(() => ({ list: vi.fn(), set: vi.fn(async () => ({ data: undefined })) }))
vi.mock('./collaborator-actions', () => ({ listPlanCollaborators: mocks.list, setPlanCollaborator: mocks.set }))

import { PlanCollaborators } from './plan-collaborators'

const ana = { value: '00000000-0000-4000-8000-000000000001', label: 'Ana Ruiz' }
const ben = { value: '00000000-0000-4000-8000-000000000002', label: 'Ben Ito' }

let host: HTMLDivElement
let root: Root
beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  mocks.set.mockClear()
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

async function draw(canEdit: boolean) {
  mocks.list.mockResolvedValue({ data: { members: [ana], choices: [ana, ben], canEdit } })
  await act(async () => root.render(<PlanCollaborators slug="meld" planId="p1" />))
}

describe('collaborators in the project drawer', () => {
  it('lists the people on the project and adds someone from the team', async () => {
    await draw(true)
    const section = host.querySelector('[data-plan-collaborators]')!
    expect(section.textContent).toContain('Ana Ruiz')
    const select = section.querySelector('select')!
    expect(Array.from(select.options).map((o) => o.textContent)).toEqual(['Add someone', 'Ben Ito'])
    await act(async () => {
      select.value = ben.value
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(mocks.set).toHaveBeenCalledWith('meld', 'p1', ben.value, true)
    expect(section.textContent).toContain('Ben Ito')
  })

  it('takes someone off', async () => {
    await draw(true)
    const off = host.querySelector('[aria-label="Take Ana Ruiz off this project"]') as HTMLButtonElement
    await act(async () => off.click())
    expect(mocks.set).toHaveBeenCalledWith('meld', 'p1', ana.value, false)
    expect(host.querySelector('ul')).toBeNull()
    expect(host.textContent).toContain('Nobody yet')
  })

  it('shows a reader the names without the controls', async () => {
    await draw(false)
    expect(host.textContent).toContain('Ana Ruiz')
    expect(host.querySelector('select')).toBeNull()
    expect(host.querySelector('[aria-label^="Take "]')).toBeNull()
  })
})
