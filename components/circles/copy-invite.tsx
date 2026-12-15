'use client'

import { useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { Button } from '@/components/ui/button'

// The invite a new Host copies and texts to three people (LIVE-3284). The message is shown in
// full so it can also be selected by hand; the button is a shortcut, never the only way.
// `button` mode (the Team onboarding link, LIVE-3786) draws only the copy button, labelled `label`, for a page
// that prints the text itself or does not need to.
export function CopyInvite({ text, label = 'Copy the invite', button = false }: { text: string; label?: string; button?: boolean }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Clipboard refused (an older browser, a locked-down webview): the text is on the page to select.
    }
  }
  const control = (
    <Button type="button" variant={button ? 'primary' : 'secondary'} size="sm" onClick={copy} className={button ? undefined : 'mt-3'}>
      {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
      {copied ? 'Copied' : label}
    </Button>
  )
  if (button) return control
  return (
    <div className="rounded-card border border-border bg-surface p-4">
      <p className="whitespace-pre-line text-body-sm leading-relaxed text-text">{text}</p>
      {control}
    </div>
  )
}
