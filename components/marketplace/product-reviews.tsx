'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { BadgeCheck, Loader2, Star } from 'lucide-react'
import { submitProductReviewAction } from '@/app/(main)/marketplace/review-actions'
import { hideProductReviewAction } from '@/app/(main)/admin/marketplace/actions'
import { isError } from '@/lib/action-result'
import type { ProductReviewsData } from '@/lib/commerce/reviews'
import { Textarea } from '@/components/ui/field'
import { Button } from '@/components/ui/button'
import { useViewer } from '@/components/layout/viewer-chrome'
import { isStaff } from '@/lib/core/roles'

// The reviews block on a Market listing / Space Shop item (Phase 8). Public read: the rating summary
// + the review wall. A signed-in buyer (not the seller) leaves ONE review they can revise
// (submitProductReviewAction upserts, and refuses without a settled order: LIVE-697). An operator
// may hide a review (reversible). Semantic DAWN tokens only, voice canon (no em dashes).

/** A read-only row of 5 stars filled to `value` (rounded). */
export function Stars({ value, className = 'h-4 w-4' }: { value: number; className?: string }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${value} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          className={`${className} ${n <= Math.round(value) ? 'fill-primary text-primary' : 'text-subtle'}`}
          aria-hidden
        />
      ))}
    </span>
  )
}

export function ProductReviews({
  productId,
  productTitle,
  reviews,
  myReview,
  signedIn,
  canReview,
  canModerate,
  variant = 'block',
}: {
  productId: string
  productTitle: string
  reviews: ProductReviewsData
  myReview: { rating: number; body: string } | null
  signedIn: boolean
  canReview: boolean
  canModerate: boolean
  /** `listing` (the Market listing page, design §4): its own "Reviews" section only once rated, no
   *  empty note, no sign-in nag, and the form folded behind "Bought this? Leave a review", since only
   *  buyers can review (LIVE-697) and an open form before purchase only ever fails. */
  variant?: 'block' | 'listing'
}) {
  const viewer = useViewer()
  const isSignedIn = viewer.signedIn || signedIn
  // ISR listings pass signedIn={false} canReview={false}; the viewer chrome hydrates the form and
  // the action is the wall. Member pages that already know pass canReview as the full gate, and a
  // false there is not overridden (a non-buyer, or the seller, must not see a form that always fails).
  const hydrateFromViewer = !signedIn && !canReview
  const allowReview = isSignedIn && (canReview || (hydrateFromViewer && viewer.signedIn))
  const allowModerate = canModerate || isStaff(viewer.webRole)

  if (variant === 'listing') {
    return (
      <ListingReviews
        productId={productId}
        reviews={reviews}
        myReview={myReview}
        allowReview={allowReview}
        allowModerate={allowModerate}
      />
    )
  }

  return (
    <div className="mt-6 space-y-5">
      <h2 className="text-body-lg font-bold text-text">Reviews</h2>

      {/* Summary: only once there is something to summarise; the empty state is the single note below. */}
      {reviews.count > 0 && (
        <div className="flex items-center gap-4 rounded-card border border-border bg-surface p-4 lift-1">
          <div className="text-center">
            <div className="text-stat-sm font-bold tabular-nums text-text">{(reviews.average ?? 0).toFixed(1)}</div>
            <Stars value={reviews.average ?? 0} />
          </div>
          <div className="text-body-sm text-muted">{`${reviews.count} review${reviews.count === 1 ? '' : 's'}`}</div>
        </div>
      )}

      {/* Write / update a review */}
      {allowReview ? (
        <ReviewForm productId={productId} initial={myReview} />
      ) : !isSignedIn ? (
        <div className="flex items-center justify-between gap-3 rounded-card border border-border bg-surface-elevated/50 p-4">
          <p className="text-body-sm text-muted">Sign in to leave a review.</p>
          <Link
            href="/sign-in"
            className="inline-flex items-center rounded-control bg-primary px-4 py-2 text-body-sm font-semibold text-on-primary transition-colors hover:bg-primary-hover"
          >
            Sign in
          </Link>
        </div>
      ) : null}

      {/* The review wall */}
      {reviews.latest.length > 0 ? (
        <ul className="space-y-3">
          {reviews.latest.map((r) => (
            <li key={r.id} className="space-y-1.5 rounded-card border border-border bg-surface p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-body-sm font-semibold text-text">
                  {r.author?.displayName ?? 'Member'}
                  {r.verifiedPurchase && (
                    <span className="inline-flex items-center gap-1 text-success" title="Verified purchase">
                      <BadgeCheck className="h-3.5 w-3.5" aria-hidden />
                      <span className="text-2xs font-semibold">Verified purchase</span>
                    </span>
                  )}
                </span>
                <Stars value={r.rating} />
              </div>
              {r.body && <p className="whitespace-pre-wrap text-body-sm leading-relaxed text-muted">{r.body}</p>}
              {allowModerate && <HideButton id={r.id} />}
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-card border border-dashed border-border p-6 text-center text-body-sm text-muted">
          {`No reviews yet. Be the first to review ${productTitle}.`}
        </p>
      )}
    </div>
  )
}

/** The Market listing's review block (design §4 "Reviews (when rated)"). Nothing at all when unrated
 *  and nobody signed in; a single quiet fold for a signed-in viewer who may have bought it. */
function ListingReviews({
  productId,
  reviews,
  myReview,
  allowReview,
  allowModerate,
}: {
  productId: string
  reviews: ProductReviewsData
  myReview: { rating: number; body: string } | null
  allowReview: boolean
  allowModerate: boolean
}) {
  const [writing, setWriting] = useState(false)
  if (reviews.count === 0 && !allowReview) return null
  const fold = allowReview ? (
    writing ? (
      <ReviewForm productId={productId} initial={myReview} />
    ) : (
      <p className="mk-smeta">
        Bought this?{' '}
        <button type="button" className="font-semibold text-text underline" onClick={() => setWriting(true)}>
          Leave a review
        </button>
      </p>
    )
  ) : null
  if (reviews.count === 0) return <div className="mk-lsec">{fold}</div>
  return (
    <section className="mk-lsec">
      <h2 className="mk-lsec-t">Reviews</h2>
      <p className="mk-smeta">
        <span className="font-semibold text-text">{`★ ${(reviews.average ?? 0).toFixed(1)}`}</span>
        {` from ${reviews.count} buyer${reviews.count === 1 ? '' : 's'}. Only people who bought can review.`}
      </p>
      <ul className="mt-4 space-y-3">
        {reviews.latest.map((r) => (
          <li key={r.id} className="space-y-1.5 rounded-card border border-border bg-surface p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-body-sm font-semibold text-text">
                {r.author?.displayName ?? 'Member'}
                {r.verifiedPurchase && (
                  <span className="inline-flex items-center gap-1 text-success" title="Verified purchase">
                    <BadgeCheck className="h-3.5 w-3.5" aria-hidden />
                    <span className="text-2xs font-semibold">Verified purchase</span>
                  </span>
                )}
              </span>
              <Stars value={r.rating} />
            </div>
            {r.body && <p className="whitespace-pre-wrap text-body-sm leading-relaxed text-muted">{r.body}</p>}
            {allowModerate && <HideButton id={r.id} />}
          </li>
        ))}
      </ul>
      {fold && <div className="mt-4">{fold}</div>}
    </section>
  )
}

/** The star-rating + body form. Upserts through submitProductReviewAction; prefilled with the
 *  member's existing review so they revise rather than duplicate. */
export function ReviewForm({ productId, initial }: { productId: string; initial: { rating: number; body: string } | null }) {
  const [rating, setRating] = useState(initial?.rating ?? 0)
  const [hover, setHover] = useState(0)
  const [body, setBody] = useState(initial?.body ?? '')
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [pending, start] = useTransition()

  const submit = () => {
    setError(null)
    setNote(null)
    if (rating < 1) {
      setError('Pick a rating first.')
      return
    }
    start(async () => {
      const res = await submitProductReviewAction(productId, { rating, body })
      if (isError(res)) setError(res.error)
      else setNote('Thanks. Your review is live.')
    })
  }

  return (
    <div className="space-y-2 rounded-card border border-border bg-surface p-4 lift-1">
      <p className="text-body-sm font-semibold text-text">{initial ? 'Update your review' : 'Leave a review'}</p>
      <div className="flex items-center gap-1" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            aria-label={`${n} star${n === 1 ? '' : 's'}`}
            onMouseEnter={() => setHover(n)}
            onClick={() => setRating(n)}
            className="p-0.5"
          >
            <Star
              className={`h-6 w-6 ${n <= (hover || rating) ? 'fill-primary text-primary' : 'text-subtle'}`}
              aria-hidden
            />
          </button>
        ))}
      </div>
      <Textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        aria-label="Share what the product or service was like"
        placeholder="Share what the product or service was like (optional)"
        rows={3}
        maxLength={2000}
      />
      {error && <p className="text-meta text-danger">{error}</p>}
      {note && (
        <p className="text-meta text-success" role="status">
          {note}
        </p>
      )}
      <div className="flex justify-end">
        <Button
          type="button"
          onClick={submit}
          disabled={pending}
        >
          {pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          {initial ? 'Update review' : 'Post review'}
        </Button>
      </div>
    </div>
  )
}

/** Operator moderation: hide a review (reversible; sets status hidden). */
function HideButton({ id }: { id: string }) {
  const [hidden, setHidden] = useState(false)
  const [pending, start] = useTransition()
  if (hidden) return <p className="text-2xs text-muted">Hidden.</p>
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        start(async () => {
          await hideProductReviewAction(id)
          setHidden(true)
        })
      }
      className="text-2xs font-semibold text-muted hover:text-danger disabled:opacity-60"
    >
      {pending ? 'Hiding' : 'Hide'}
    </button>
  )
}
