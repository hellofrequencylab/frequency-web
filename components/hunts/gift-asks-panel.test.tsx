import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import type { GiftAskItem } from '@/lib/hunts/gift-admin'

vi.mock('@/app/(main)/hunts/finance/actions', () => ({ approveGiftAskAction: vi.fn(), proposeGiftAskAction: vi.fn(), withdrawGiftAskAction: vi.fn() }))
vi.mock('@/lib/spaces/store', () => ({ getSpaceBySlug: vi.fn() }))
vi.mock('@/lib/hunts/commerce-store', () => ({ db: vi.fn() }))

import { HuntGiftAsksPanel } from './gift-asks-panel'

const ask = (over: Partial<GiftAskItem>): GiftAskItem => ({ id: 'a1', huntId: 'h1', huntTitle: 'North County Trail', beneficiaryName: 'Soul Scape', headline: null, state: 'proposed', approvedAt: null, ...over })

it('offers approval only on a proposed ask and withdrawal only on an open one', () => {
  const html = renderToStaticMarkup(<HuntGiftAsksPanel said={null} asks={[ask({}), ask({ id: 'a2', state: 'open', approvedAt: '2026-11-29T18:00:00Z' }), ask({ id: 'a3', state: 'withdrawn', approvedAt: '2026-11-29T18:00:00Z' })]} />)
  expect(html.match(/Approve and open/g)).toHaveLength(1)
  expect(html.match(/>Withdraw</g)).toHaveLength(1)
  expect(html).toContain('Approved and open since 2026-11-29')
  expect(html).toContain('Gifts go to Soul Scape')
})

it('says what happened in plain words and ignores an answer it does not know', () => {
  expect(renderToStaticMarkup(<HuntGiftAsksPanel said="already_has_ask" asks={[]} />)).toContain('That Trail already has a gift ask.')
  expect(renderToStaticMarkup(<HuntGiftAsksPanel said="<script>" asks={[]} />)).not.toContain('role="status"')
  expect(renderToStaticMarkup(<HuntGiftAsksPanel said={null} asks={[]} />)).toContain('No Trail has a gift ask yet.')
})
