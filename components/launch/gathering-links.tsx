'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'

/** Copy only. A blocked clipboard leaves a selectable link, never a false success. */
export function GatheringLinks({ links }: { links: readonly { label: string; href: string }[] }) {
  const [result, setResult] = useState<{ label: string; url: string; copied: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  async function copy(label: string, path: string) {
    if (busy) return
    const url = window.location.origin + path
    setBusy(true)
    try {
      await navigator.clipboard.writeText(url)
      setResult({ label, url, copied: true })
    } catch {
      setResult({ label, url, copied: false })
    } finally {
      setBusy(false)
    }
  }
  return (
    <details className="rounded-card border border-border p-4">
      <summary className="cursor-pointer text-body-sm font-semibold text-text">Copy a link to invite people</summary>
      <p className="mt-2 text-body-sm text-muted">Use one link for your guests and a separate one for each confirmed feature. Everyone lands on the same event.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {links.map(({ label, href }) => (
          <Button key={href} type="button" variant="secondary" size="sm" disabled={busy}
            aria-label={'Copy link for ' + label} onClick={() => copy(label, href)}>{label}</Button>
        ))}
      </div>
      <p aria-live="polite" className="mt-2 text-body-sm text-text">
        {result && (result.copied ? result.label + ' link copied.' : 'Select and copy the link below.')}
      </p>
      {result && !result.copied && <input readOnly value={result.url} aria-label={result.label + ' link'}
        onFocus={e => e.currentTarget.select()} className="w-full rounded-md border border-border p-2 text-body-sm" />}
      <p className="mt-2 text-meta text-muted">These links help identify first visits. At check-in, ask newcomers how they heard about the gathering.</p>
    </details>
  )
}
