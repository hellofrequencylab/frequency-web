// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { CrmMemberDetailPane } from './crm-member-detail'

vi.mock('next/navigation', () => ({ useRouter: () => ({}) }))
vi.mock('@/modules/crm/client', () => ({}))
vi.mock('@/lib/spaces/platform-email-actions', () => ({}))
vi.mock('@/components/frequency/email/writer-popup-host', () => ({ useEmailWriterPopup: () => null }))
vi.mock('./message-path', () => ({ MessagePathFold: () => null }))

it('shows recorded opens and clicks on the selected contact and clears them when access changes', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const el = document.createElement('div')
  const root = createRoot(el)
  const detail = { displayName: 'Alex Local', profileId: 'fixture', handle: 'example' }
  const scope = { spaceId: 'local', slug: 'example' }
  const engagement = { sent: 9, opened: 7, clicked: 4, replied: 2, lastTouch: null }
  try {
    await act(async () =>
      root.render(<CrmMemberDetailPane messageScope={scope} detail={{ ...detail, engagement }} />),
    )
    const button = [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('More about Alex'))
    expect(button?.getAttribute('aria-expanded')).toBe('false')
    await act(async () => button?.click())
    expect(button?.getAttribute('aria-expanded')).toBe('true')
    for (const [label, n] of [
      ['Sent', 9],
      ['Opened', 7],
      ['Clicked', 4],
      ['Replied', 2],
    ] as const) {
      const stat = [...el.querySelectorAll('*')].find((x) => x.textContent?.trim() === label)
      expect(stat?.parentElement?.textContent).toContain(String(n))
    }
    await act(async () => root.render(<CrmMemberDetailPane messageScope={scope} detail={detail} />))
    expect(el.textContent).not.toContain('Opened')
    expect(el.textContent).not.toContain('Clicked')
  } finally {
    await act(async () => root.unmount())
    vi.unstubAllGlobals()
  }
})
