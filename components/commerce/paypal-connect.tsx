'use client'

import { useState, useTransition } from 'react'
import { buttonClasses } from '@/components/ui/button'
import { disconnectPayPal, startPayPalConnect } from '@/lib/commerce/providers/paypal-connect-actions'

// CONNECT YOUR OWN PAYPAL (LIVE-4991). One row on the Get paid page. Not connected: one button that
// opens PayPal's own sign-up or sign-in, which sends the owner back to /settings/payments/paypal.
// Connected: the merchant id's last four and Disconnect. Nothing to paste.

export function PayPalConnect({ slug, live, hint }: { slug: string; live: boolean; hint: string | null }) {
  const [busy, start] = useTransition()
  const [note, setNote] = useState<{ ok: boolean; message: string } | null>(null)

  return (
    <li className="px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <span className="text-body-sm font-semibold text-text">PayPal and Venmo</span>
        <span className={live ? 'text-body-sm text-primary-strong' : 'text-body-sm text-muted'}>
          {live ? `Connected, account ending ${hint ?? ''}` : 'Not connected'}
        </span>
      </div>
      <p className="mt-1 text-body-sm text-muted">
        Buyers pay you with PayPal or Venmo, straight into your own PayPal business account. Frequency takes no fee on it.
      </p>
      <button
        type="button"
        disabled={busy}
        className={`mt-3 ${buttonClasses(live ? 'secondary' : 'primary', 'sm')}`}
        onClick={() =>
          start(async () => {
            const res = live ? await disconnectPayPal(slug) : await startPayPalConnect(slug)
            if (res.url) window.location.assign(res.url)
            else setNote(res)
          })
        }
      >
        {busy ? (live ? 'Disconnecting…' : 'Opening PayPal…') : live ? 'Disconnect' : 'Connect PayPal'}
      </button>
      {note && (
        <p role="status" className={note.ok ? 'mt-2 text-body-sm text-text' : 'mt-2 text-body-sm text-danger'}>
          {note.message}
        </p>
      )}
    </li>
  )
}
