// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { SpotlightPageEditor } from './spotlight-page-editor'
import { validatePageSettings } from '@/lib/spotlight/link-in-bio'
import { saveSpotlightPage } from '@/app/(main)/settings/profile/spotlight-page-actions'
import type { SpotlightRow } from '@/lib/spotlight/privacy'

vi.mock('@/app/(main)/settings/profile/spotlight-page-actions', () => ({ saveSpotlightPage: vi.fn() }))
vi.mock('@/app/(main)/settings/profile/actions', () => ({
  setMySpotlightEnabled: vi.fn(),
  setSpotlightPublished: vi.fn(),
}))
vi.mock('@/components/admin/modules/personal-appearance-module', () => ({
  PersonalAppearanceModule: () => null,
}))

it('retains the visible order and a new title when an older save finishes late', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const profile = { handle: 'member', display_name: 'Member' } as SpotlightRow
  const initial = validatePageSettings({
    links: [
      { id: 'one', title: 'First', url: 'https://example.org/one' },
      { id: 'two', title: 'Second', url: 'https://example.org/two' },
    ],
  })
  const action = vi.mocked(saveSpotlightPage)
  let finish!: (response: Awaited<ReturnType<typeof saveSpotlightPage>>) => void
  action.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  const save = () => [...host.querySelectorAll('button')].find((b) => b.textContent === 'Save changes')!
  const preview = () =>
    [...host.querySelectorAll('aside a[href^="https://example.org/"]')].map((el) => el.textContent)
  try {
    await act(async () =>
      root.render(
        <SpotlightPageEditor profile={profile} initial={initial} enabled published maxLinks={12} />,
      ),
    )
    expect(preview()).toEqual(['First', 'Second'])
    await act(async () => host.querySelector<HTMLButtonElement>('button[aria-label="Move down"]')!.click())
    expect(preview()).toEqual(['Second', 'First'])
    await act(async () => save().click())
    const sent = validatePageSettings(action.mock.calls[0]![0])
    expect(sent.links.map((l) => l.id)).toEqual(['two', 'one'])
    await act(async () => {
      const title = host.querySelector<HTMLInputElement>('#t-one')!
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(title, 'Updated')
      title.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(preview()).toEqual(['Second', 'Updated'])
    await act(async () => finish({ saved: sent }))
    expect(preview()).toEqual(['Second', 'Updated'])
    expect(save().disabled).toBe(false)
    action.mockResolvedValueOnce({})
    await act(async () => save().click())
    expect(validatePageSettings(action.mock.calls[1]![0]).links.map((l) => l.title)).toEqual([
      'Second',
      'Updated',
    ])
    expect(save().disabled).toBe(true)
  } finally {
    await act(async () => root.unmount())
    host.remove()
    vi.unstubAllGlobals()
  }
})
