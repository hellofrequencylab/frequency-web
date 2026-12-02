'use client'

import { useState } from 'react'
import { Copy, Check, Download, ExternalLink } from 'lucide-react'
import { buttonClasses } from '@/components/ui/button'
import { formatPriceCents } from '@/lib/commerce/types'
import type { OrderDelivery } from '@/lib/commerce/digital-delivery'

// What a digital order hands over, shown in the on-page confirmation the moment it is paid
// (SCAN-1463): each gift card code with a copy button, and a button for a download or a link.
// The receipt email carries the same things, so nothing here is the only copy.

function CopyCode({ code }: { code: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard?.writeText(code).then(() => setCopied(true), () => {})
      }}
      className="inline-flex items-center gap-1 text-meta text-muted transition-colors hover:text-text"
      aria-label={`Copy ${code}`}
    >
      {copied ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
      {copied ? 'Copied' : 'Copy'}
    </button>
  )
}

export function OrderHandover({ deliveries }: { deliveries: OrderDelivery[] }) {
  if (!deliveries.length) return null
  return (
    <div className="mt-3 space-y-3">
      {deliveries.map((d, i) => (
        <div key={`${d.title}-${i}`} className="space-y-1.5">
          {d.mode === 'gift_card' ? (
            (d.codes ?? []).length ? (
              (d.codes ?? []).map((c) => (
                <div key={c.code} className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-border bg-surface px-3 py-2">
                  <div className="min-w-0">
                    <p className="eyebrow text-muted">Gift card · {formatPriceCents(c.cents, c.currency)}</p>
                    <p className="font-mono text-body font-bold tracking-wider text-text">{c.code}</p>
                  </div>
                  <CopyCode code={c.code} />
                </div>
              ))
            ) : (
              <p className="text-meta text-muted">Your gift card code is on its way by email.</p>
            )
          ) : d.url ? (
            <a
              href={d.url}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonClasses('primary', 'sm')}
            >
              {d.mode === 'download' ? <Download className="h-4 w-4" aria-hidden /> : <ExternalLink className="h-4 w-4" aria-hidden />}
              {d.mode === 'download' ? `Download ${d.title}` : d.label || 'Open your link'}
            </a>
          ) : (
            <p className="text-meta text-muted">The seller will send {d.title} to your email.</p>
          )}
          {d.note && <p className="text-meta text-muted">{d.note}</p>}
        </div>
      ))}
    </div>
  )
}
