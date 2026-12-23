// @vitest-environment jsdom
import { act, type ComponentProps, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { ConnectedWebsiteEditor } from './website-editor'
import { useWebsiteFeatureSource } from './feature-source-context'
import type { WebsiteFeatures } from '@/lib/sites/editor/live-data'

const fetchSource = vi.hoisted(() => vi.fn())
vi.mock('@/lib/sites/editor/actions', () => ({ loadWebsiteFeatureSource: fetchSource }))
vi.mock('@/lib/sites/editor/media-actions', () => ({}))
vi.mock('@/lib/sites/editor/menu-actions', () => ({}))
vi.mock('@/lib/sites/editor/token-request-actions', () => ({}))
vi.mock('@/lib/page-editor/config', () => ({ config: {} }))
vi.mock('@/components/spaces/site-menu-actions', () => ({ SiteMenuActionsProvider: ({ children }: { children: ReactNode }) => children }))
vi.mock('next/dynamic', () => ({ default: () => null }))
vi.mock('./shell', () => ({
  WebsiteEditorShell: function Source({ metadata }: { metadata: { websiteFeatures: WebsiteFeatures } }) {
    const { load, error } = useWebsiteFeatureSource()
    return <button onClick={() => void load('items', 'events')}>{error ?? metadata.websiteFeatures['["events","items"]']?.[0]?.title}</button>
  },
}))

it('shares an in-flight source, permits refresh after success, and recovers after losing the connection', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const container = document.createElement('div')
  const root = createRoot(container)
  try {
    const props = { host: 'sample.example.test' } as ComponentProps<typeof ConnectedWebsiteEditor>
    act(() => root.render(<ConnectedWebsiteEditor {...props} />))
    const button = container.querySelector('button')!
    fetchSource.mockResolvedValueOnce({ ok: true, items: [{ title: 'Winter' }] })
    await act(async () => { button.click(); button.click() })
    expect(fetchSource).toHaveBeenCalledExactlyOnceWith('sample.example.test', 'events')
    expect(button.textContent).toBe('Winter')
    fetchSource.mockRejectedValueOnce(Error('offline'))
    await act(async () => { button.click() })
    expect(button.textContent).toContain('Could not load')
    fetchSource.mockResolvedValueOnce({ ok: true, items: [{ title: 'Spring' }] })
    await act(async () => { button.click() })
    expect(button.textContent).toBe('Spring')
  } finally {
    act(() => root.unmount())
    vi.unstubAllGlobals()
  }
})
