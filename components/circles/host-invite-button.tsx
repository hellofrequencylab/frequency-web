'use client'

import { askConfirm } from '@/lib/ui/ask'
import { useState, useTransition } from 'react'
import { Link2, Check, Loader2 } from 'lucide-react'
import { createHostInviteLink } from '@/app/(main)/circles/actions'
import { isError } from '@/lib/action-result'
import { buttonClasses } from '@/components/ui/button'

// Generate + copy a circle invite link. Every failure is RENDERED: a refusal from the
// server gate used to land in console.error, so a manager the old host-only gate turned
// away saw a button that did nothing at all.
export function HostInviteButton({ circleId }: { circleId: string }) {
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  async function handleClick(replace = false) {
    if (replace && !(await askConfirm('Make a new invite link? Every link you shared before stops working.'))) return
    setError(null)
    startTransition(async () => {
      try {
        const res = await createHostInviteLink(circleId, replace)
        if (isError(res)) {
          setError(res.error)
          return
        }
        const url = `${window.location.origin}/join/${res.data.token}`
        try {
          await navigator.clipboard.writeText(url)
        } catch {
          const el = document.createElement('textarea')
          el.value = url
          document.body.appendChild(el)
          el.select()
          document.execCommand('copy')
          document.body.removeChild(el)
        }
        setCopied(true)
        setTimeout(() => setCopied(false), 2500)
      } catch (err) {
        console.error('[HostInviteButton]', err)
        setError('Could not create an invite link. Try again in a moment.')
      }
    })
  }

  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button
        onClick={() => handleClick()}
        disabled={isPending}
        className={buttonClasses('secondary', 'sm')}
        title={copied ? 'Link copied!' : 'Copy the invite link'}
      >
        {isPending ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : copied ? (
          <Check className="w-3.5 h-3.5 text-success" />
        ) : (
          <Link2 className="w-3.5 h-3.5" />
        )}
        {copied ? 'Copied!' : 'Invite link'}
      </button>
      <button type="button" onClick={() => handleClick(true)} disabled={isPending} className="text-meta text-muted underline hover:text-text">
        Replace the link
      </button>
      {error && (
        <span role="alert" className="text-meta text-danger">
          {error}
        </span>
      )}
    </span>
  )
}
