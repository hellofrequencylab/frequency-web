// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { ItemForm } from './item-form'
import { createSpaceProductAction } from './shop-actions'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('./shop-actions', () => ({ createSpaceProductAction: vi.fn() }))
vi.mock('@/components/loom/loom-picker', () => ({ LoomPicker: () => null }))
vi.mock('@/components/airwaves/recording-attach-manager', () => ({ RecordingAttachManager: () => null }))
vi.mock('@/components/studio/writing-questions', () => ({ WritingQuestions: () => null }))
vi.mock('@/components/ui/multi-image-upload', () => ({
  MultiImageUpload: ({ onChange }: { onChange: (value: string[]) => void }) =>
    <button type="button" id="test-photo" onClick={() => onChange(['space/shirt.jpg'])}>Add photo</button>,
}))

const host = document.createElement('div')
const root = createRoot(host)
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
})

function fill(selector: string, text: string) {
  const el = host.querySelector<HTMLInputElement>(selector)!
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, text)
  act(() => { el.dispatchEvent(new Event('input', { bubbles: true })) })
}

it('preserves a partially filled size instead of publishing the item without its stock cap', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.mocked(createSpaceProductAction).mockResolvedValue({ error: 'Test stop' })
  document.body.append(host)
  act(() => { root.render(<ItemForm mode="create" slug="shirts" />) })
  fill('[name=title]', 'Cotton shirt')
  fill('[name=price]', '16')
  act(() => host.querySelector<HTMLButtonElement>('#test-photo')!.click())
  act(() => Array.from(host.querySelectorAll('button')).find(b => b.textContent?.includes('Add a variant'))!.click())
  fill('[aria-label="Variant 1 stock"]', '2')
  fill('[aria-label="Variant 1 price in USD"]', '18.50')
  const form = host.querySelector('form')!
  expect(form.checkValidity()).toBe(true)
  await act(async () => form.requestSubmit())
  expect(createSpaceProductAction).not.toHaveBeenCalled()
  expect(host.textContent).toContain('Name variant 1')
  fill('[aria-label="Variant 1 name"]', 'Small')
  await act(async () => form.requestSubmit())
  expect(createSpaceProductAction).toHaveBeenCalledTimes(1)
  const fd = vi.mocked(createSpaceProductAction).mock.calls[0][1]
  expect(fd.get('price')).toBe('16')
  expect(JSON.parse(String(fd.get('images')))).toEqual(['space/shirt.jpg'])
  expect(JSON.parse(String(fd.get('variants')))).toEqual([
    expect.objectContaining({ name: 'Small', stock: 2, priceCents: 1850 }),
  ])
})
