// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }))
vi.mock('next/link', () => ({ default: ({ children, href, ...rest }: { children: React.ReactNode; href: string }) => <a href={href} {...rest}>{children}</a> }))
const actions = vi.hoisted(() => ({
  createSpaceCampaign: vi.fn(async () => ({ data: { id: 'c1' } })),
  updateSpaceCampaign: vi.fn(async () => ({ data: undefined })),
  scheduleSpaceCampaign: vi.fn(async () => ({ data: undefined })),
  sendSpaceCampaign: vi.fn(async () => ({ data: { recipientCount: 5, notReached: 0 } })),
  sendSpaceCampaignTest: vi.fn(async () => ({ data: { to: 'me@example.test' } })),
  cancelScheduledSpaceCampaign: vi.fn(async () => ({ data: undefined })),
}))
vi.mock('@/lib/spaces/campaigns-actions', () => actions)
const preview = {
  state: 'available' as const,
  topic: 'marketing',
  matched: 9,
  eligible: 5,
  excluded: { invalid: 0, duplicate: 0, unknownConsent: 0, unsubscribed: 3, suppressed: 1, muted: 0 },
}
vi.mock('@/components/spaces/email/audience-picker', () => ({
  AudiencePicker: ({ onCountChange, onPreviewChange }: { onCountChange?: (n: number) => void; onPreviewChange?: (p: typeof preview) => void }) => {
    useEffect(() => {
      onPreviewChange?.(preview)
      onCountChange?.(5)
    }, [onCountChange, onPreviewChange])
    return null
  },
}))
vi.mock('@/components/spaces/email/template-picker', () => ({ TemplatePicker: () => null }))
import { DesktopWriter } from './desktop-writer'

// EMAIL-164: the desktop writer puts the envelope in the email, runs the checks beside it, and Review says who
// is left out before the one button, which holds the send for 10 seconds.

let root: Root, container: HTMLDivElement
beforeEach(async () => {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container)
  await act(async () => {
    root.render(<DesktopWriter spaceId="s1" slug="s" brandName="Our Space" tags={[]} canSend initial={{ subject: 'Hello', body: 'Come by on Sunday.', topic: 'marketing', filter: { tag: null } }} />)
  })
})
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.clearAllMocks() })

const button = (text: string) => [...document.querySelectorAll('button')].find((b) => b.textContent?.includes(text)) as HTMLButtonElement | undefined
const click = async (el?: HTMLElement) => { await act(async () => el!.click()) }

describe('DesktopWriter (EMAIL-164)', () => {
  it('writes the envelope in the email and shows the checks beside it', () => {
    expect(container.textContent).toContain('From')
    expect(container.textContent).toContain('Our Space')
    expect(container.textContent).toContain('5 people')
    expect(container.textContent).toContain('All 8 passed. This is ready to send.')
  })

  it('reviews who is left out, then holds the send for 10 seconds and Undo stops it', async () => {
    await click(button('Review and send'))
    expect(document.body.textContent).toContain('Left out: 3 unsubscribed, 1 bounced or marked spam.')
    await click(button('Send now, to 5 people'))
    expect(document.body.textContent).toContain('in 10 seconds')
    await click(button('Undo'))
    expect(actions.sendSpaceCampaign).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('Not sent. It is still here.')
  })
})
