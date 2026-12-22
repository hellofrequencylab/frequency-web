'use client'

import { useState, useTransition } from 'react'
import { Mail, Check } from 'lucide-react'
import { inviteByEmail } from '@/app/(main)/circles/actions'
import { Input } from '@/components/ui/field'
import { Button } from '@/components/ui/button'

// Invite by email from Host Tools. Sends through the durable email queue.
export function HostInviteEmail({ circleId }: { circleId: string }) {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  function submit() {
    if (!email) return
    setError(null)
    start(async () => {
      // A thrown server-action error (a network blip, a server fault) reaches the client as an
      // opaque digest, so it is caught and RENDERED here too. An invite that silently does
      // nothing is worse than one that says it failed.
      try {
        const res = await inviteByEmail(circleId, email)
        if (res.ok) {
          setSent(true)
          setEmail('')
          setTimeout(() => setSent(false), 3000)
        } else {
          setError(res.error ?? 'Could not send invite.')
        }
      } catch (err) {
        console.error('[HostInviteEmail]', err)
        setError('Could not send that invite. Try again in a moment.')
      }
    })
  }

  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
      <Input
        type="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="Invite by email"
        aria-label="Invite by email"
        className="min-w-0 px-2.5 text-meta sm:w-auto sm:py-1.5"
      />
      <Button
        onClick={submit}
        disabled={pending || !email}
        variant="secondary" size="xs" className="w-full sm:w-auto"
      >
        {sent ? <Check className="w-3.5 h-3.5" /> : <Mail className="w-3.5 h-3.5" />}
        {pending ? 'Sending…' : sent ? 'Sent' : 'Send invite'}
      </Button>
      {error && (
        <span role="alert" className="text-meta text-danger">
          {error}
        </span>
      )}
    </div>
  )
}
