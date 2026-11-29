'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowRightLeft, Gift, Undo2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { compTicketFromManage, releaseCompFromManage, transferTicketFromManage } from './attendance-actions'

// Comp, transfer and take back (LIVE-2571). Each action re-checks the caller as host, cohost or
// staff on the server and does its change in one database statement.

const COMP_ERRORS: Record<string, string> = {
  invalid_email: 'That email does not look right.',
  invalid_qty: 'Pick between 1 and 10 tickets.',
  sold_out: 'That ticket type is sold out.',
  no_tier: 'That ticket type is not on this event.',
  no_event: 'This event is cancelled.',
  forbidden: 'Only the host can do that.',
}

const TRANSFER_ERRORS: Record<string, string> = {
  invalid_email: 'That email does not look right.',
  not_found: 'This ticket can no longer move.',
  attended: 'They already came in, so this ticket stays with them.',
  same_holder: 'They already hold this ticket.',
  forbidden: 'Only the host can do that.',
}

export interface CompTierOption {
  id: string
  name: string
}

/** Give someone a ticket at no charge. They get the ticket by email. */
export function CompTicketForm({ eventId, slug, tiers }: { eventId: string; slug: string; tiers: CompTierOption[] }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [email, setEmail] = useState('')
  const [tierId, setTierId] = useState(tiers[0]?.id ?? '')
  const [qty, setQty] = useState(1)
  const [note, setNote] = useState<string | null>(null)
  const [pending, start] = useTransition()

  const run = () =>
    start(async () => {
      setNote(null)
      const r = await compTicketFromManage(eventId, slug, { email, ticketTypeId: tierId || null, qty })
      if (!r.ok) {
        setNote(COMP_ERRORS[r.error] ?? 'That did not go through. Try again.')
        return
      }
      setEmail('')
      setQty(1)
      setOpen(false)
      setNote('Ticket sent')
      router.refresh()
    })

  if (!open) {
    return (
      <span className="inline-flex items-center gap-2">
        <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
          <Gift className="h-3.5 w-3.5" />
          Comp a ticket
        </Button>
        {note && (
          <span role="status" className="text-meta text-muted">
            {note}
          </span>
        )}
      </span>
    )
  }

  return (
    <form
      className="flex w-full flex-wrap items-end gap-2 rounded-card border border-border bg-surface p-3"
      onSubmit={(e) => {
        e.preventDefault()
        run()
      }}
    >
      <label className="flex min-w-[12rem] flex-1 flex-col gap-1 text-meta text-muted">
        Their email
        <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" />
      </label>
      {tiers.length > 0 && (
        <label className="flex flex-col gap-1 text-meta text-muted">
          Ticket type
          <Select
            value={tierId}
            onChange={(e) => setTierId(e.target.value)}
            options={tiers.map((t) => ({ value: t.id, label: t.name }))}
            wrapperClassName="inline-block w-max max-w-full"
          />
        </label>
      )}
      <label className="flex w-20 flex-col gap-1 text-meta text-muted">
        How many
        <Input type="number" min={1} max={10} value={qty} onChange={(e) => setQty(Number(e.target.value) || 1)} />
      </label>
      <Button size="sm" type="submit" disabled={pending}>
        {pending ? 'Sending…' : 'Send ticket'}
      </Button>
      <Button size="sm" variant="ghost" type="button" onClick={() => setOpen(false)} disabled={pending}>
        Cancel
      </Button>
      {note && (
        <span role="alert" className="w-full text-meta text-danger">
          {note}
        </span>
      )}
    </form>
  )
}

/** Move this ticket to someone else. The person who paid stays on record for any refund. */
export function TransferTicketButton({ eventId, slug, ticketId }: { eventId: string; slug: string; ticketId: string }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  const run = () =>
    start(async () => {
      setError(null)
      const r = await transferTicketFromManage(eventId, slug, ticketId, email)
      if (!r.ok) {
        setError(TRANSFER_ERRORS[r.error] ?? 'That did not go through. Try again.')
        return
      }
      setOpen(false)
      setEmail('')
      router.refresh()
    })

  if (!open) {
    return (
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)} aria-label="Transfer ticket">
        <ArrowRightLeft className="h-3.5 w-3.5" />
        Transfer
      </Button>
    )
  }
  return (
    <form
      className="inline-flex shrink-0 flex-wrap items-center gap-1.5"
      onSubmit={(e) => {
        e.preventDefault()
        run()
      }}
    >
      <Input
        type="email"
        required
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="New holder's email"
        aria-label="New holder's email"
        className="w-48"
      />
      <Button size="sm" type="submit" disabled={pending}>
        {pending ? 'Moving…' : 'Move it'}
      </Button>
      <Button size="sm" variant="ghost" type="button" onClick={() => setOpen(false)} disabled={pending}>
        Keep
      </Button>
      {error && (
        <span role="alert" className="text-meta text-danger">
          {error}
        </span>
      )}
    </form>
  )
}

/** Take back a comp. Two taps, because the guest loses their seat. */
export function ReleaseCompButton({ eventId, slug, ticketId }: { eventId: string; slug: string; ticketId: string }) {
  const router = useRouter()
  const [asking, setAsking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  const run = () =>
    start(async () => {
      setError(null)
      const r = await releaseCompFromManage(eventId, slug, ticketId)
      if (!r.ok) {
        setError('That did not go through. Try again.')
        return
      }
      setAsking(false)
      router.refresh()
    })

  return (
    <span className="inline-flex shrink-0 items-center gap-1.5">
      {asking ? (
        <>
          <Button size="sm" variant="danger" onClick={run} disabled={pending}>
            {pending ? 'Taking back…' : 'Take back the comp'}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setAsking(false)} disabled={pending}>
            Keep
          </Button>
        </>
      ) : (
        <Button size="sm" variant="ghost" onClick={() => setAsking(true)} aria-label="Take back comp ticket">
          <Undo2 className="h-3.5 w-3.5" />
          Take back
        </Button>
      )}
      {error && (
        <span role="alert" className="text-meta text-danger">
          {error}
        </span>
      )}
    </span>
  )
}
