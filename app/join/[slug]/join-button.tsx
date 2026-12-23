'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { joinViaInviteLink } from '@/app/(main)/admin/actions'
import { isError } from '@/lib/action-result'
import { buttonClasses } from '@/components/ui/button'

export function JoinButton({ token, circleName, frequency = false }: { token: string; circleName: string; frequency?: boolean }) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  function handleJoin() {
    setError(null)
    startTransition(async () => {
      try {
        const res = await joinViaInviteLink(token)
        if (!isError(res)) {
          router.push(`/circles/${res.data.slug ?? res.data.circleId}`)
          return
        }
        setError(res.error)
        // The page re-reads who may use this link, so a tab opened before a removal shows why.
        router.refresh()
      } catch (err) {
        console.error('[JoinButton]', err)
        setError('Could not join. Try again in a moment.')
      }
    })
  }

  return (
    <>
    <button
      onClick={handleJoin}
      disabled={isPending}
      className={frequency ? 'btn fq-iri-btn' : buttonClasses('primary', 'md', 'w-full')}
    >
      {isPending && <Loader2 className="w-4 h-4 animate-spin" />}
      {isPending ? 'Joining…' : `Join ${circleName}`}
    </button>
    {error && <p role="alert" className="mt-2 text-body-sm text-danger">{error}</p>}
    </>
  )
}
