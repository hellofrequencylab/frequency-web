import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'

const viewer = vi.hoisted(() => ({ current: {} as { signedIn: boolean; profile?: { handle: string } } }))
vi.mock('@/components/layout/viewer-chrome', () => ({ useViewer: () => viewer.current }))
const { ViewerOwnerSwap } = await import('./viewer-owner-swap')

const draw = (handle: string | null, seller: string | null) => {
  viewer.current = handle ? { signedIn: true, profile: { handle } } : { signedIn: false }
  return renderToStaticMarkup(
    <ViewerOwnerSwap sellerHandle={seller} editHref="/classifieds/1/edit" allHref="/classifieds#your-listings">
      <button>Message Maya</button>
    </ViewerOwnerSwap>,
  )
}

describe('a seller on their own listing page (LIVE-4698)', () => {
  it('offers the seller Edit instead of a message to themselves', () => {
    const html = draw('maya', 'maya')
    expect(html).toContain('href="/classifieds/1/edit"')
    expect(html).toContain('href="/classifieds#your-listings"')
    expect(html).not.toContain('Message Maya')
  })
  it('leaves everyone else the message button', () => {
    for (const html of [draw('theo', 'maya'), draw(null, 'maya'), draw('theo', null), draw(null, null)]) {
      expect(html).toContain('Message Maya')
      expect(html).not.toContain('Edit listing')
    }
  })
  it('is on every kind of listing page', () => {
    for (const page of ['components/frequency/members/marketplace/listing-detail.tsx', 'app/(public)/market/[id]/page.tsx'])
      expect(readFileSync(page, 'utf8')).toContain('<ViewerOwnerSwap sellerHandle=')
  })
})
