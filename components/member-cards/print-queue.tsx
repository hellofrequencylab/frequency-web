'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import {
  cancelPrintedCard,
  preparePrintedCard,
  previewPrintedCard,
  requestPrintedCard,
  submitPrintedCard,
  type PrintQueueRow,
} from '@/lib/member-cards/print-actions'

// PRINTED CARD QUEUE in the CyberUnicorn console (LIVE-4886). Staff only; every server action holds the
// gate. Three clicks so a person sees the card before money moves: Add (records it, nothing sent),
// Prepare (makes the InstantCard card and print job, shows InstantCard's own preview, costs nothing),
// Send to print (the one step that spends the InstantCard balance, refused while ordering is off).
// Copy obeys CONTENT-VOICE: plain, no em dashes.

const DESIGN: Record<string, string> = { crew: 'Crew', business: 'Business', founder: 'Founder' }
const STATUS: Record<string, string> = {
  requested: 'Waiting',
  submitted: 'Sent to print',
  shipped: 'Shipped',
  cancelled: 'Cancelled',
  failed: 'Failed',
}

const EMPTY_ADDRESS = { fullName: '', phone: '', line1: '', line2: '', city: '', state: '', zip: '', country: 'US' }

type Preview = { id: string; front: string | null; back: string | null; pending: boolean }

export function PrintQueue({ rows, orderingOn, shipping }: { rows: PrintQueueRow[]; orderingOn: boolean; shipping: { id: string; name: string }[] }) {
  const router = useRouter()
  const [handle, setHandle] = useState('')
  const [address, setAddress] = useState(EMPTY_ADDRESS)
  const [shippingId, setShippingId] = useState(shipping[0]?.id ?? '')
  const [preview, setPreview] = useState<Preview | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [pending, start] = useTransition()

  const set = (k: keyof typeof EMPTY_ADDRESS) => (e: React.ChangeEvent<HTMLInputElement>) => setAddress((a) => ({ ...a, [k]: e.target.value }))

  function run<T>(job: () => Promise<{ data: T } | { error: string }>, done: (data: T) => string | void) {
    setNote(null)
    start(async () => {
      const out = await job()
      if ('error' in out) return setNote(out.error)
      const msg = done(out.data)
      if (msg) setNote(msg)
      router.refresh()
    })
  }

  function add() {
    run(
      () => requestPrintedCard(handle, address),
      (d) => {
        setHandle('')
        setAddress(EMPTY_ADDRESS)
        return `Added a ${DESIGN[d.design] ?? d.design} card to the queue. Nothing was sent yet.`
      },
    )
  }

  return (
    <div className="space-y-6">
      <p className="text-body-sm text-muted">
        {orderingOn
          ? 'Ordering is on. Send to print spends the InstantCard balance.'
          : 'Ordering is off, so nothing can be sent to print. You can still add and prepare cards.'}
      </p>

      <div className="space-y-3">
        <h3 className="font-semibold">Add a member&apos;s card</h3>
        <p className="text-meta text-muted">The card rules pick the design. Free members, and Crew who have not paid enough yet, get no printed card.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Member handle">
            <Input value={handle} onChange={(e) => setHandle(e.target.value)} placeholder="@handle" disabled={pending} />
          </Field>
          <Field label="Full name on the envelope">
            <Input value={address.fullName} onChange={set('fullName')} disabled={pending} />
          </Field>
          <Field label="Street">
            <Input value={address.line1} onChange={set('line1')} disabled={pending} />
          </Field>
          <Field label="Apartment or suite" hint="Optional.">
            <Input value={address.line2} onChange={set('line2')} disabled={pending} />
          </Field>
          <Field label="City">
            <Input value={address.city} onChange={set('city')} disabled={pending} />
          </Field>
          <Field label="State">
            <Input value={address.state} onChange={set('state')} disabled={pending} />
          </Field>
          <Field label="ZIP">
            <Input value={address.zip} onChange={set('zip')} disabled={pending} />
          </Field>
          <Field label="Phone" hint="Optional. Some carriers ask for it.">
            <Input value={address.phone} onChange={set('phone')} disabled={pending} />
          </Field>
        </div>
        <Button type="button" onClick={add} disabled={pending || !handle.trim()}>
          Add to queue
        </Button>
      </div>

      <div className="space-y-3">
        <h3 className="font-semibold">Queue</h3>
        <Field label="Shipping method" hint={shipping.length ? 'From the InstantCard account.' : 'InstantCard did not list any. Type the method number.'}>
          {shipping.length ? (
            <Select
              value={shippingId}
              onChange={(e) => setShippingId(e.target.value)}
              disabled={pending}
            >
              {shipping.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </Select>
          ) : (
            <Input value={shippingId} onChange={(e) => setShippingId(e.target.value)} inputMode="numeric" disabled={pending} />
          )}
        </Field>
        {rows.length === 0 ? (
          <p className="text-meta text-muted">No printed cards yet.</p>
        ) : (
          <ul className="divide-y divide-border rounded-card border border-border">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-body-sm font-medium">
                    {r.name} {r.handle && <span className="text-muted">@{r.handle}</span>}
                  </p>
                  <p className="text-meta text-muted">
                    {DESIGN[r.design] ?? r.design} · {r.reason === 'replacement' ? 'Replacement' : 'First card'} · {STATUS[r.status] ?? r.status}
                    {r.vendorJobId ? ` · job ${r.vendorJobId}` : ''}
                  </p>
                </div>
                {r.status === 'requested' && (
                  <div className="flex flex-wrap gap-2">
                    {!r.vendorJobId ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={pending}
                        onClick={() => run(() => preparePrintedCard(r.id, shippingId, {}), (d) => void setPreview({ id: r.id, ...d }))}
                      >
                        Prepare
                      </Button>
                    ) : (
                      <>
                        <Button type="button" size="sm" variant="secondary" disabled={pending} onClick={() => run(() => previewPrintedCard(r.id), (d) => void setPreview({ id: r.id, ...d }))}>
                          Preview
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          disabled={pending || !orderingOn}
                          onClick={() => run(() => submitPrintedCard(r.id), (d) => `Sent to print. InstantCard says ${d.status}.`)}
                        >
                          Send to print
                        </Button>
                      </>
                    )}
                    <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => run(() => cancelPrintedCard(r.id), () => 'Cancelled. Nothing was printed.')}>
                      Cancel
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {preview && (
        <div className="space-y-2">
          <h3 className="font-semibold">InstantCard preview</h3>
          {preview.pending ? (
            <p className="text-meta text-muted">InstantCard is still drawing this card. Press Preview again in a minute.</p>
          ) : (
            <div className="flex flex-wrap gap-4">
              {/* eslint-disable-next-line @next/next/no-img-element -- InstantCard's own PNG, a data URI */}
              {preview.front && <img src={preview.front} alt="Card front" className="w-72 rounded-card border border-border" />}
              {/* eslint-disable-next-line @next/next/no-img-element -- InstantCard's own PNG, a data URI */}
              {preview.back && <img src={preview.back} alt="Card back" className="w-72 rounded-card border border-border" />}
            </div>
          )}
        </div>
      )}

      {note && (
        <p role="status" className="text-meta text-muted">
          {note}
        </p>
      )}
    </div>
  )
}
