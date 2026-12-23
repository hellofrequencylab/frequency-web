// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// LIVE-4841: a listing page is cached for everyone, so what the person looking may do is decided in the browser.
const h = vi.hoisted(() => ({ viewer: { signedIn: false } as Record<string, unknown>, contact: vi.fn(), remove: vi.fn() }))
vi.mock('@/components/layout/viewer-chrome', () => ({ useViewer: () => h.viewer }))
vi.mock('@/lib/marketplace/listing-offers', () => ({ submitListingContact: h.contact }))
vi.mock('@/lib/marketplace/listing-qna-actions', () => ({ postListingComment: vi.fn(), deleteListingComment: h.remove }))
vi.mock('@/lib/supabase/client', () => ({ createClient: vi.fn() }))
vi.mock('@/lib/messages/dock-open', () => ({ openDockThread: vi.fn() }))
vi.mock('@/components/ui/dialog', () => ({ Dialog: ({ open, children }: { open: boolean; children: React.ReactNode }) => (open ? <div>{children}</div> : null) }))

import { ListingContactDialog } from './listing-contact-dialog'
import { ListingQna } from './listing-qna'

let root: Root
let box: HTMLDivElement
const show = (node: React.ReactNode) => act(async () => root.render(node))
const press = (name: string) =>
  act(async () => [...box.querySelectorAll('button')].find((b) => b.textContent?.includes(name))!.click())
const type = (input: HTMLInputElement, value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  h.contact.mockReset().mockResolvedValue({ conversationId: 'c1' })
  box = document.createElement('div')
  root = createRoot(box)
})
afterEach(async () => {
  await act(async () => root.unmount())
})

const contact = (
  <ListingContactDialog targetKind="market_listing" targetId="l1" sellerName="Maya" triggerLabel="Message Maya" viewerSignedIn={false} prefill="Hi" canOffer highestOfferCents={null} revalidatePath="/classifieds/l1" />
)

describe('the offer box, where a page turns it on', () => {
  it('shows to a signed-in buyer and sends the price', async () => {
    h.viewer = { signedIn: true }
    await show(contact)
    await press('Message Maya')
    await type(box.querySelector('#listing-contact-offer')!, '$1,299.50')
    await press('Send message')
    expect(h.contact).toHaveBeenCalledWith(expect.objectContaining({ offerCents: 129950 }))
  })

  it.each(['abc', '-5', '1.2.3', '99999999999'])('asks again for %s instead of sending without the offer', async (offer) => {
    h.viewer = { signedIn: true }
    await show(contact)
    await press('Message Maya')
    await type(box.querySelector('#listing-contact-offer')!, offer)
    await press('Send message')
    expect(h.contact).not.toHaveBeenCalled()
    expect(box.textContent).toContain('Write your offer as a dollar amount')
  })

  it('asks a signed-out visitor to sign in, with no offer box', async () => {
    h.viewer = { signedIn: false }
    await show(contact)
    await press('Message Maya')
    expect(box.querySelector('#listing-contact-offer')).toBeNull()
  })
})

describe('removing a question on a cached listing', () => {
  const author = { id: 'p1', displayName: 'Jonah', handle: 'jonah', avatarUrl: null }
  const removes = async (viewer: Record<string, unknown>) => {
    h.viewer = viewer
    await show(
      <ListingQna targetKind="market_listing" targetId="l1" revalidatePath="/classifieds/l1" comments={[{ id: 'q1', body: 'Still there?', imageUrl: null, createdAt: '2026-12-20T00:00:00Z', author }]} canPost={false} canModerate={false} myProfileId={null} isOwner={false} ownerHandle="maya" />,
    )
    return box.querySelectorAll('[aria-label="Delete comment"]').length === 1
  }

  it('is open to the asker, the seller and staff, and to nobody else', async () => {
    expect(await removes({ signedIn: true, profile: { handle: 'jonah' } })).toBe(true)
    expect(await removes({ signedIn: true, profile: { handle: 'maya' } })).toBe(true)
    expect(await removes({ signedIn: true, profile: { handle: 'rosa' }, webRole: 'admin' })).toBe(true)
    expect(await removes({ signedIn: true, profile: { handle: 'omar' } })).toBe(false)
    expect(await removes({ signedIn: false })).toBe(false)
  })

  it.each([
    ['the site refuses it', () => Promise.resolve({ error: 'That did not come off. Try again.' }), 'That did not come off'],
    ['the connection drops', () => Promise.reject(new TypeError('Failed to fetch')), 'Check your connection'],
  ])('says so when %s', async (_why, answer, words) => {
    await removes({ signedIn: true, profile: { handle: 'jonah' } })
    h.remove.mockImplementationOnce(answer)
    await act(async () => box.querySelector<HTMLButtonElement>('[aria-label="Delete comment"]')!.click())
    expect(box.querySelector('[role="alert"]')?.textContent).toContain(words)
  })
})
