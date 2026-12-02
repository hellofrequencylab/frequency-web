// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'

// The conversation on a Deal's card (owner 2026-12-02: the Messages tab, "about the same layout as our CRM
// messaging function"): their emails on the left, ours on the right, and a door into the full thread.

const load = vi.hoisted(() => vi.fn())
vi.mock('./deal-conversation-actions', () => ({ loadDealConversation: load }))

import { DealConversation } from './deal-conversation'

let host: HTMLDivElement
let root: Root
beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  load.mockReset()
})

describe('DealConversation', () => {
  it('shows each email, ours and theirs, oldest first, with the inbox link', async () => {
    load.mockResolvedValue({
      data: {
        messages: [
          { id: 'm1', conversationId: 'c1', direction: 'outbound', authorName: 'Daniel', subject: 'Hi', body: 'Saw your event. Want to talk?', occurredAt: '2026-12-01T18:00:00Z' },
          { id: 'm2', conversationId: 'c1', direction: 'inbound', authorName: 'Robert', subject: 'Hi', body: 'Sure, Thursday works.', occurredAt: '2026-12-02T18:00:00Z' },
        ],
        inboxHref: '/admin/crm/conversations?id=c1',
      },
    })
    await act(async () => root.render(<DealConversation slug="frequency" planId="11111111-1111-1111-1111-111111111111" />))
    const rows = Array.from(host.querySelectorAll('[data-direction]'))
    expect(rows.map((r) => r.getAttribute('data-direction'))).toEqual(['outbound', 'inbound'])
    expect(rows[1].textContent).toContain('Sure, Thursday works.')
    expect(host.querySelector('a')?.getAttribute('href')).toBe('/admin/crm/conversations?id=c1')
  })

  it('says so when nothing has been sent yet', async () => {
    load.mockResolvedValue({ data: { messages: [], inboxHref: null } })
    await act(async () => root.render(<DealConversation slug="frequency" planId="11111111-1111-1111-1111-111111111111" />))
    expect(host.textContent).toContain('No emails with them yet')
  })
})
