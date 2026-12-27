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
vi.mock('@/components/spaces/email/audience-picker', () => ({
  AudiencePicker: ({ onCountChange }: { onCountChange?: (n: number) => void }) => {
    useEffect(() => onCountChange?.(5), [onCountChange])
    return null
  },
}))
vi.mock('@/components/spaces/email/template-picker', () => ({ TemplatePicker: () => null }))
import { PhoneWriter } from './phone-writer'

// EMAIL-163: the phone writer says what the last button will do, and Undo stops a send before it leaves.

let root: Root, container: HTMLDivElement
beforeEach(async () => {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container)
  await act(async () => {
    root.render(<PhoneWriter spaceId="s1" slug="cedar" brandName="Cedar" tags={[]} canSend initial={{ subject: 'Hello', body: 'Come by on Sunday.', topic: 'marketing', filter: { tag: null } }} />)
  })
})
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.clearAllMocks() })

const button = (text: string) => [...document.querySelectorAll('button')].find((b) => b.textContent?.includes(text)) as HTMLButtonElement | undefined
const click = async (el?: HTMLElement) => { await act(async () => el!.click()) }

describe('PhoneWriter (EMAIL-163)', () => {
  it('reviews with one button that says what it does and to how many', async () => {
    await click(button('Review'))
    expect(button('Send now, to 5 people')).toBeTruthy()
    expect(document.body.textContent).toContain('All 8 passed. This is ready to send.')
  })

  it('holds a send for 10 seconds and Undo stops it', async () => {
    await click(button('Review'))
    await click(button('Send now, to 5 people'))
    expect(document.body.textContent).toContain('in 10 seconds')
    await click(button('Undo'))
    expect(actions.sendSpaceCampaign).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('Not sent. It is still here.')
  })
})
