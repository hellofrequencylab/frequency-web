// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
vi.mock('next/navigation', () => ({ usePathname: () => '/market/sell', useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
vi.mock('@/lib/loom/picker-actions', () => ({ uploadLoomImage: vi.fn() }))
vi.mock('@/lib/library/image-shrink', () => ({ prepareImageForUpload: vi.fn(), SERVER_MAX_BYTES: 1000 }))
vi.mock('@/components/loom/loom-picker', () => ({ LoomPicker: () => null }))
import { PRODUCT_MANIFEST } from '@/lib/studio/entities/product'
import { CommerceSpark } from './commerce-spark'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
let root: Root
let box: HTMLDivElement
afterEach(() => { act(() => root.unmount()); box.remove() })

it('reviews only what the form sends, and saving an unchanged price keeps it (LIVE-4702)', async () => {
  const create = vi.fn(async () => null)
  box = document.createElement('div')
  document.body.append(box)
  root = createRoot(box)
  await act(async () => root.render(
    <CommerceSpark
      manifest={PRODUCT_MANIFEST}
      eyebrow="List a product"
      doors={{ title: 'What are you selling?', description: '', manualLabel: 'Build it yourself' }}
      details={{ title: 'The details', description: '' }}
      review={{ title: 'Have a look', description: '', createLabel: 'List it' }}
      initialDraft={{ title: 'Tea bowl', productKind: 'physical', images: [], description: '', priceCents: 120050, currency: 'usd', marketPublished: true, status: 'active' }}
      onDraftCopy={vi.fn()}
      onCreate={create}
      cancel={{ label: 'Not now', href: '/market' }}
    />,
  ))
  const click = async (match: (b: HTMLButtonElement) => boolean) => {
    const button = [...box.querySelectorAll('button')].find(match)
    expect(button).toBeDefined()
    await act(async () => button!.click())
  }
  const named = (name: string) => (b: HTMLButtonElement) => b.textContent?.trim() === name
  await click((b) => !!b.textContent?.includes('Build it yourself'))
  await click(named('Review it'))

  expect(box.textContent).toContain('Tea bowl')
  expect(box.textContent).toMatch(/\$1,?200\.50/)
  for (const unsent of ['Status', 'Also list in the Market', 'Currency']) expect(box.textContent).not.toContain(unsent)

  await click(named('Edit Price'))
  await click(named('Save'))
  await click(named('List it'))
  expect(create).toHaveBeenCalledWith(expect.objectContaining({ title: 'Tea bowl', priceCents: 120050 }))
})

it('says what is wrong with a price before the review, and limits the name (LIVE-4830)', async () => {
  const create = vi.fn(async () => null)
  box = document.createElement('div')
  document.body.append(box)
  root = createRoot(box)
  const at = (priceCents: number, key: string) => act(async () => root.render(
    <CommerceSpark
      key={key}
      manifest={PRODUCT_MANIFEST}
      eyebrow="List a product"
      doors={{ title: 'What are you selling?', description: '', manualLabel: 'Build it yourself' }}
      details={{ title: 'The details', description: '' }}
      review={{ title: 'Have a look', description: '', createLabel: 'List it' }}
      initialDraft={{ title: 'Tea bowl', images: [], description: '', priceCents }}
      onDraftCopy={vi.fn()}
      onCreate={create}
      cancel={{ label: 'Not now', href: '/market' }}
    />,
  ))
  const click = (text: string) => act(async () => [...box.querySelectorAll('button')].find((b) => b.textContent?.includes(text))!.click())
  for (const [cents, said] of [[100, 'A paid item starts at $3.'], [99_999_999_999_900, 'The highest price is $1,000,000.']] as const) {
    await at(cents, String(cents))
    await click('Build it yourself')
    expect(box.querySelector('input')!.maxLength).toBe(200)
    await click('Review it')
    expect(box.textContent).toContain(said)
    expect(box.textContent).not.toContain('Have a look')
  }
  await at(0, 'free')
  await click('Build it yourself')
  await click('Review it')
  expect(box.textContent).toContain('Have a look')
})
