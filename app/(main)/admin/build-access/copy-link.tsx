'use client'

import { useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { Button } from '@/components/ui/button'

// One invite link with a copy button (LIVE-3691). The full link stays on the page to select by hand.
export function CopyLink({ url, label }: { url: string; label: string }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Clipboard refused: the link is on the page to select.
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <code className="min-w-0 break-all rounded-card bg-surface-sunken px-2 py-1 text-meta text-muted">{url}</code>
      <Button type="button" variant="secondary" size="sm" onClick={copy} aria-label={`Copy the ${label} link`}>
        {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
        {copied ? 'Copied' : 'Copy link'}
      </Button>
    </div>
  )
}
