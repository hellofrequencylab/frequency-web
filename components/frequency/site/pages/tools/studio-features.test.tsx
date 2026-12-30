// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import PublicMapPage from '@/app/(marketing)/tools/mindmap/page'
import QrToolPage from '@/app/(marketing)/tools/qr/page'
import { stories } from '../app-studio/app-stories'

vi.mock('@/lib/auth', () => ({ getCachedViewerProfile: async () => null }))
vi.mock('next/link', () => ({ default: 'a' }))
vi.mock('@/lib/analytics/observe', () => ({ observe: vi.fn() }))

it.each(['maps', 'qr'] as const)('shows all three %s capabilities below the guest tools', async (id) => {
  const el = document.createElement('div')
  el.innerHTML = renderToStaticMarkup(id === 'maps' ? await PublicMapPage() : QrToolPage())
  expect(el.querySelectorAll('h1')).toHaveLength(1)
  const area = el.querySelector('[aria-label="Full app features"]')
  expect(area?.textContent).toContain(id === 'maps' ? 'Sign in' : 'managed code')
  expect(area?.querySelectorAll('h2')).toHaveLength(3)
  for (const [title, body] of stories[id].points) {
    const heading = [...area!.querySelectorAll('h2')].find((node) => node.textContent === title)
    expect(heading?.nextElementSibling?.textContent).toBe(body)
  }
})
