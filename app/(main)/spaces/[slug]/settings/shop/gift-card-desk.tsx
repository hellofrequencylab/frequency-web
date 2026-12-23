'use client'

import { useState, useTransition, type FormEvent } from 'react'
import { Gift } from 'lucide-react'
import { buttonClasses } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/field'
import { formatPriceCents } from '@/lib/commerce/types'
import { formatDateMedium } from '@/lib/format-date'
import type { GiftCardLookup } from '@/lib/commerce/digital-delivery'
import { lookupGiftCardAction, redeemGiftCardAction } from './shop-actions'

// THE GIFT CARD DESK (SCAN-1464, owner ruling 2026-12-01: "Hand redeem now, online later"). A buyer
// shows their code at a session; the team types it, sees what is left, and takes some or all of it.
// Every redemption is kept with who took it and when, so the balance has a history.

export function GiftCardDesk({ slug }: { slug: string }) {
  const [code, setCode] = useState('')
  const [card, setCard] = useState<GiftCardLookup | null>(null)
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const [pending, start] = useTransition()

  function lookUp(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setSaved(null)
    start(async () => {
      const res = await lookupGiftCardAction(slug, code)
      if ('error' in res) {
        setCard(null)
        setError(res.error)
        return
      }
      setCard(res.card)
      setAmount((res.card.balanceCents / 100).toFixed(2))
    })
  }

  function redeem(e: FormEvent) {
    e.preventDefault()
    if (!card) return
    setError(null)
    setSaved(null)
    start(async () => {
      const res = await redeemGiftCardAction(slug, { code: card.code, amount: Number(amount), note })
      if ('error' in res) {
        setError(res.error)
        return
      }
      setCard(res.card)
      setNote('')
      setAmount((res.card.balanceCents / 100).toFixed(2))
      setSaved(`Taken. ${formatPriceCents(res.card.balanceCents, res.card.currency)} left.`)
    })
  }

  return (
    <section className="rounded-card border border-border bg-surface p-4">
      <div className="flex items-center gap-2">
        <Gift className="h-4 w-4 text-muted" aria-hidden />
        <h3 className="text-body font-semibold text-text">Redeem a gift card</h3>
      </div>
      <p className="mt-1 text-meta text-muted">Type the code the buyer shows you. You can take part of it and save the rest for next time.</p>
      <form onSubmit={lookUp} className="mt-3 flex flex-wrap items-end gap-2">
        <div className="min-w-[14rem] flex-1">
          <Label htmlFor={`gift-code-${slug}`}>Code</Label>
          <Input
            id={`gift-code-${slug}`}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder="GIFT-XXXX-XXXX-XXXX"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            className="font-mono"
          />
        </div>
        <button type="submit" disabled={pending || !code.trim()} className={buttonClasses('secondary', 'md')}>
          Look up
        </button>
      </form>

      {card && (
        <div className="mt-4 space-y-3 border-t border-border pt-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div className="min-w-0">
              <p className="font-mono text-body-sm font-bold text-text">{card.code}</p>
              <p className="text-meta text-muted">
                {card.title} · bought {formatDateMedium(new Date(card.issuedAt))}
                {card.buyer ? ` · ${card.buyer}` : ''}
              </p>
            </div>
            <p className="text-body font-bold text-text">
              {formatPriceCents(card.balanceCents, card.currency)}
              <span className="text-meta font-normal text-muted"> left of {formatPriceCents(card.initialCents, card.currency)}</span>
            </p>
          </div>

          {!card.valid ? (
            <p className="text-body-sm text-warning">This gift card was refunded and is no longer good.</p>
          ) : card.balanceCents > 0 ? (
            <form onSubmit={redeem} className="flex flex-wrap items-end gap-2">
              <div className="w-32">
                <Label htmlFor={`gift-amount-${slug}`}>Amount (USD)</Label>
                <Input
                  id={`gift-amount-${slug}`}
                  type="number"
                  min="0.01"
                  max={card.balanceCents / 100}
                  step="0.01"
                  inputMode="decimal"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </div>
              <div className="min-w-[10rem] flex-1">
                <Label htmlFor={`gift-note-${slug}`}>Note (optional)</Label>
                <Input
                  id={`gift-note-${slug}`}
                  maxLength={200}
                  placeholder="e.g. 60 min Reiki"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </div>
              <button type="submit" disabled={pending} className={buttonClasses('primary', 'md')}>
                Redeem
              </button>
            </form>
          ) : (
            <p className="text-body-sm text-muted">This gift card has been used up.</p>
          )}

          {card.redemptions.length > 0 && (
            <ul className="space-y-1 text-meta text-muted">
              {[...card.redemptions].reverse().map((r, i) => (
                <li key={`${r.at}-${i}`}>
                  {formatDateMedium(new Date(r.at))} · {formatPriceCents(Math.abs(r.cents), card.currency)}
                  {r.note ? ` · ${r.note}` : ''}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {saved && <p className="mt-2 text-body-sm text-text" role="status">{saved}</p>}
      {error && <p className="mt-2 text-body-sm text-warning" role="alert">{error}</p>}
    </section>
  )
}
