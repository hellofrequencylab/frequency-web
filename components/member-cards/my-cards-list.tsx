'use client'

import { formatDateMedium } from '@/lib/format-date'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Nfc } from 'lucide-react'
import { Switch } from '@/components/ui/switch'
import { formatCardNumber } from '@/lib/member-cards/face'
import { setMyCardOn, setSpaceCardOn } from '@/lib/member-cards/actions'
import type { OwnedCard } from '@/lib/member-cards/store'

// The member's own cards on /crew/card (LIVE-1282): the printed number, the edition and a per-card
// on/off. Off is the lost-card switch for ONE card (member_cards.active), apart from the face's Pause,
// which covers every card at once. Optimistic: the switch flips, dims while the write is in flight,
// and flips back with the error line if it fails. The Space card view under Check in renders the same
// list with `spaceId`, so a Space owner gets the same switches for its cards (LIVE-1297). A card staff
// replaced has no switch: it stays off for good. Neither has a team card the Space revoked under
// Counter scanners: the Space's switch brings back only a card that same switch turned off. In the member's own list, a card a Space issued can be
// switched off here and only that Space switches it back on (its team does that under Check in, Counter
// scanners), and the row says so before the press and says who to ask after it. Copy obeys CONTENT-VOICE.

const EDITION = { founders: 'Founders edition', crew: 'Crew edition' } as const

function day(iso: string): string {
  return formatDateMedium(iso)
}

export function MyCardsList({ cards, spaceId }: { cards: OwnedCard[]; spaceId?: string }) {
  return (
    <ul className="space-y-2">
      {cards.map((c) => (
        <CardRow key={c.id} card={c} spaceId={spaceId} />
      ))}
    </ul>
  )
}

function CardRow({ card, spaceId }: { card: OwnedCard; spaceId?: string }) {
  const router = useRouter()
  const [on, setOn] = useState(card.active)
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const number = formatCardNumber(card.cardNumber) ?? 'Card'
  const labelId = `card-${card.id}-label`
  // The member's own list only: the Space's list switches its own cards both ways.
  const spaceOnly = !spaceId && card.spaceIssued ? (card.spaceName ?? 'That Space') : null
  // The Space's own list only: revoked under Counter scanners, so there is nothing to switch.
  const revoked = !!spaceId && card.revokedBySpace === true && !card.replaced

  function flip(next: boolean) {
    setOn(next)
    setError(null)
    start(async () => {
      try {
        const r = spaceId ? await setSpaceCardOn(spaceId, card.id, next) : await setMyCardOn(card.id, next)
        if ('error' in r) {
          setOn(!next)
          setError(r.error)
          return
        }
      } catch {
        setOn(!next)
        setError('Could not confirm the card change. Check your connection and try again.')
        return
      }
      router.refresh()
    })
  }

  return (
    <li className="flex items-center gap-3 rounded-card border border-border bg-surface px-3 py-2.5">
      <Nfc aria-hidden className="h-5 w-5 shrink-0 text-muted" />
      <div className="min-w-0 grow">
        <p id={labelId} className="text-body-sm font-bold tabular-nums text-text">
          {number} <span className="font-normal text-muted">· {EDITION[card.edition]}</span>
        </p>
        <p className="text-meta text-muted">
          {card.spaceName ? `Checks in at ${card.spaceName}` : 'Your Frequency card'}
          {card.lastUsedAt ? ` · last tapped ${day(card.lastUsedAt)}` : ` · added ${day(card.createdAt)}`}
          {card.replaced ? ' · replaced' : revoked ? ' · revoked' : !on && ' · off'}
        </p>
        {card.replaced ? (
          <p className="text-meta text-muted">A new card took its place. This one stays off.</p>
        ) : revoked ? (
          <p className="text-meta text-muted">Revoked under Counter scanners. This card stays off.</p>
        ) : (
          spaceOnly &&
          (card.pausedByHolder && !on ? (
            <p className="text-meta text-muted">You switched this card off. Ask {spaceOnly} to switch it back on.</p>
          ) : (
            <p className="text-meta text-muted">You can switch it off here. Only {spaceOnly} can switch it back on.</p>
          ))
        )}
        {error && (
          <p role="alert" className="text-meta font-medium text-danger">
            {error}
          </p>
        )}
      </div>
      {!card.replaced && !revoked && (
        <Switch aria-labelledby={labelId} checked={on} pending={pending} disabled={!!spaceOnly && !on && !pending} onCheckedChange={flip} />
      )}
    </li>
  )
}
