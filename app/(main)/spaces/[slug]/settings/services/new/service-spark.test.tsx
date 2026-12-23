// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  create: vi.fn(),
  push: vi.fn(),
  spark: null as null | { onCreate: (draft: Record<string, unknown>) => Promise<string | null> },
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: h.push }) }))
vi.mock('@/components/studio/commerce/commerce-spark', () => ({
  CommerceSpark: (props: typeof h.spark) => {
    h.spark = props
    return null
  },
}))
vi.mock('@/app/(main)/spaces/[slug]/settings/shop/shop-actions', () => ({ createSpaceProductAction: h.create, draftListingCopyAction: vi.fn() }))

import { ServiceSpark } from './service-spark'

let root: Root
beforeEach(async () => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  h.create.mockReset().mockResolvedValue({ data: undefined })
  h.push.mockReset()
  root = createRoot(document.createElement('div'))
  await act(async () => root.render(<ServiceSpark slug="sample-studio" spaceId="s1" spaceName="Sample Studio" payoutPrompt={null} />))
})
afterEach(() => act(async () => root.unmount()))

const draft = (priceModel: string, priceCents: number | null) => ({
  title: 'Guided stretch', category: '', description: '', images: [], priceCents, metadata: { service: { priceModel } },
})

describe('adding a service', () => {
  it.each(['fixed', 'from'])('asks for the price a "%s" service is missing (LIVE-4829)', async (model) => {
    expect(await h.spark!.onCreate(draft(model, null))).toBe('Add a price, or choose Free or Contact for pricing.')
    expect(h.create).not.toHaveBeenCalled()
  })

  it.each(['free', 'contact'])('needs no price for "%s"', async (model) => {
    expect(await h.spark!.onCreate(draft(model, null))).toBeNull()
    expect(h.create).toHaveBeenCalledTimes(1)
    expect(h.push).toHaveBeenCalledWith('/spaces/sample-studio/settings/shop?tab=catalog')
  })

  it('shows why the Shop refused it, and stays (LIVE-4797)', async () => {
    h.create.mockResolvedValue({ error: 'This Shop is full on its plan.' })
    expect(await h.spark!.onCreate(draft('fixed', 8000))).toBe('This Shop is full on its plan.')
    expect(h.push).not.toHaveBeenCalled()
  })
})
