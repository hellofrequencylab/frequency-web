import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/app/(main)/events/[slug]/social-actions', () => ({ messageHost: vi.fn() }))
vi.mock('@/lib/messages/dock-open', () => ({ openDockThread: vi.fn() }))

import type { HostLite } from '@/lib/events/active-event'
import { HostPersonCredit } from './host-person-credit'

const host = { handle: 'sam', display_name: 'Sam', avatar_url: null } as HostLite
const html = (canMessage: boolean, signInHref: string | null) =>
  renderToStaticMarkup(<HostPersonCredit host={host} eventId="e" canMessage={canMessage} signInHref={signInHref} />)

describe('HostPersonCredit', () => {
  it('asks a signed-out visitor to sign in', () => {
    expect(html(false, '/sign-in')).toContain('Sign in to message the host')
  })
  it('gives a signed-in guest the message button', () => {
    expect(html(true, null)).toContain('Message Host')
  })
  it('shows the host neither', () => {
    expect(html(false, null)).not.toMatch(/Sign in to message|Message Host/)
  })
})
