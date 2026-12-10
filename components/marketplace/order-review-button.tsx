'use client'

import { useState } from 'react'
import { Star } from 'lucide-react'
import { ReviewForm } from '@/components/marketplace/product-reviews'

// THE BUYER'S REVIEW DOOR ON /orders (LIVE-3316). The Market listing folds its form behind "Bought this?",
// but the place a buyer actually comes back to is their order. Each settled line that is still a product
// carries "Leave a review" (or "Edit your review" with their stars), opening the same form and the same
// gated action (submitProductReviewAction refuses anyone without a settled order for it).
export function OrderReviewButton({
  productId,
  title,
  mine,
}: {
  productId: string
  title: string
  mine: { rating: number; body: string } | null
}) {
  const [open, setOpen] = useState(false)
  if (open) return <ReviewForm productId={productId} initial={mine} />
  return (
    <button
      type="button"
      data-order-review={mine ? 'edit' : 'new'}
      onClick={() => setOpen(true)}
      className="btn sm quiet"
      aria-label={mine ? `Edit your review of ${title}` : `Leave a review of ${title}`}
    >
      <Star className="h-4 w-4" aria-hidden />
      {mine ? `Edit your review · ${mine.rating}★` : 'Leave a review'}
    </button>
  )
}
