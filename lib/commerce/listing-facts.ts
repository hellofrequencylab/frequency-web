import type { DeliveryMode } from './delivery'
import type { ProductCondition, ProductKind } from './types'

// THE LISTING FACTS (design_handoff_marketplace_redesign §4, content column): the Details rows and
// the "Delivery and returns" / "Booking and changes" cards on /market/<id>. PURE, and built only from
// what the seller saved: a fact that is not stored is left out, never guessed (no shipping times, no
// return windows nobody promised). LIVE-3305.

/** The kit icons these cards use (a subset of ListingFactIcon, kept here so lib never imports components). */
export type ListingFactIcon = 'send' | 'download' | 'giveback' | 'link' | 'clock' | 'check' | 'message'

export interface ListingFactsInput {
  isService: boolean
  productKind: ProductKind
  condition: ProductCondition | null
  category: string | null
  delivery: DeliveryMode | null
  durationMin: number | null
  cancellationWindowHours: number | null
  /** The listing takes payment on this page. Delivery cards only make sense when it does. */
  canCheckout: boolean
  sellerName: string
}

export interface ListingFacts {
  details: { label: string; value: string }[]
  cardsTitle: string
  cards: { icon: ListingFactIcon; title: string; body: string }[]
}

const DELIVERY_ROW: Record<DeliveryMode, string> = {
  ship: 'Shipped or handed over',
  download: 'Download',
  gift_card: 'Gift card by email',
  link: 'Online access',
}

const DELIVERY_CARD: Record<DeliveryMode, { icon: ListingFactIcon; title: string; body: string }> = {
  ship: { icon: 'send', title: 'Ships or hands over', body: 'You add your address when you pay. The seller ships it or arranges a handover.' },
  download: { icon: 'download', title: 'Instant download', body: 'Your download link shows the moment you pay and comes with your receipt.' },
  gift_card: { icon: 'giveback', title: 'Code by email', body: 'Your gift card code is emailed as soon as you pay, worth what you paid.' },
  link: { icon: 'link', title: 'Access right away', body: 'You go straight to the seller’s page the moment you pay.' },
}

function hours(h: number): string {
  return h % 24 === 0 && h >= 48 ? `${h / 24} days` : `${h} hours`
}

export function listingFacts(input: ListingFactsInput): ListingFacts {
  const details: ListingFacts['details'] = []
  const cards: ListingFacts['cards'] = []

  if (input.isService) {
    details.push({ label: 'Type', value: 'Service' })
    if (input.durationMin) details.push({ label: 'Length', value: `${input.durationMin} minutes` })
  } else if (input.productKind === 'ticket') {
    details.push({ label: 'Type', value: 'Ticket' })
  } else {
    details.push({ label: 'Type', value: input.delivery ? DELIVERY_ROW[input.delivery] : 'Product' })
    if (input.productKind === 'physical' && input.condition) {
      details.push({ label: 'Condition', value: input.condition === 'new' ? 'New' : 'Used' })
    }
  }
  if (input.category?.trim()) details.push({ label: 'Category', value: input.category.trim() })

  if (input.isService) {
    if (input.canCheckout) cards.push({ icon: 'clock', title: 'Pick your time', body: 'Book an open slot on this page. It is held for you while you pay.' })
    cards.push(
      input.cancellationWindowHours
        ? {
            icon: 'check',
            title: 'Free cancellation',
            body: `Cancel for free up to ${hours(input.cancellationWindowHours)} before your time.`,
          }
        : { icon: 'message', title: 'Changes', body: `To move or cancel, message ${input.sellerName}.` },
    )
    return { details, cardsTitle: 'Booking and changes', cards: input.canCheckout || input.cancellationWindowHours ? cards : [] }
  }

  if (input.canCheckout && input.delivery) {
    cards.push(DELIVERY_CARD[input.delivery])
    cards.push({ icon: 'message', title: 'Questions or returns', body: `Message ${input.sellerName} from your order. Returns are arranged with the seller.` })
  }
  return { details, cardsTitle: 'Delivery and returns', cards }
}
