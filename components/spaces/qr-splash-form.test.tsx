// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { QrSplashForm } from './qr-splash-form'

const save = vi.hoisted(() => vi.fn().mockResolvedValue({ ok: true }))
vi.mock('@/lib/qr/space-codes-actions', () => ({ setCodeSplash: save, createSpaceCode: vi.fn() }))
vi.mock('@/modules/qr/client', () => ({ CodeTools: () => null, CodeLibrary: () => null }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))
it('sends the same artwork and links when the operator changes only the heading', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const root = createRoot(document.body.appendChild(document.createElement('div')))
  const splash = {
    heading: 'Before',
    blurb: 'Visit us',
    imageUrl: 'https://example.org/photo.jpg',
    links: [
      { label: 'Book', url: 'https://example.org/book' },
      { label: 'Visit', url: 'https://example.org/visit' },
    ],
  }
  const code = {
    id: 'code-a',
    slug: 'printed',
    title: 'Paint',
    destinationType: 'url' as const,
    targetUrl: 'https://example.org',
    active: true,
    scanCount: 8,
    createdAt: '2026-12-28',
    hasSplash: true,
    splash,
  }
  const press = async (text: string) => {
    await act(async () => {
      Array.from(document.querySelectorAll('button'))
        .find((b) => b.textContent?.includes(text))!
        .click()
    })
  }
  try {
    await act(() => root.render(<QrSplashForm spaceId="a" slug="a" codes={[code]} codeCap={1} capReached />))
    await press('Edit splash')
    const field = document.querySelector('#splash-heading-code-a') as HTMLInputElement
    expect(field.value).toBe('Before')
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, 'After')
      field.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await press('Save splash')
    expect(save).toHaveBeenCalledWith('code-a', { ...splash, heading: 'After' })
  } finally {
    act(() => root.unmount())
    vi.unstubAllGlobals()
  }
})
