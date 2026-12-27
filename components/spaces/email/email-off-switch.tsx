'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { isError } from '@/lib/action-result'
import { askConfirm } from '@/lib/ui/ask'
import { setSpaceEmailEnabled } from '@/lib/spaces/campaigns-actions'
import { turnOffQuestion } from '@/lib/spaces/email-settings-core'

// TURN EMAIL OFF (EMAIL-155, screen D9b). The Space kill switch, asked once first. Off stops campaigns,
// scheduled sends and sequences (the drip runner reads the same switch); nobody loses their place. Turning it
// back on goes through EmailEnableCard, which keeps the owner's anti-spam promise. Gated server-side.

export function EmailOffSwitch({ spaceId, slug, scheduled, sequences }: { spaceId: string; slug: string; scheduled: number; sequences: number }) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  async function turnOff() {
    if (pending) return
    const yes = await askConfirm(turnOffQuestion(scheduled, sequences), { yes: 'Turn email off', no: 'Keep it on', danger: true })
    if (!yes) return
    setError(null)
    start(async () => {
      const res = await setSpaceEmailEnabled(spaceId, slug, false, false)
      if (isError(res)) {
        setError(res.error)
        return
      }
      router.refresh()
    })
  }

  return (
    <div className="space-y-2">
      <Button variant="secondary" size="md" onClick={turnOff} disabled={pending}>
        {pending ? 'Turning off' : 'Turn email off'}
      </Button>
      {error && <p role="alert" className="text-body-sm text-danger">{error}</p>}
    </div>
  )
}
