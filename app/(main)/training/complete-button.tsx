'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Check } from 'lucide-react'
import { buttonClasses } from '@/components/ui/button'
import { markTrainingComplete } from './actions'

export function CompleteButton({ reward, role }: { reward: number; role: string }) {
  const [pending, start] = useTransition()
  const [failed, setFailed] = useState(false)
  const router = useRouter()
  return (
    <div>
      <button
        type="button"
        disabled={pending}
        onClick={() => start(async () => {
          setFailed(false)
          const result = await markTrainingComplete(role).catch(() => null)
          setFailed(!result?.ok)
          router.refresh()
        })}
        className={buttonClasses('primary')}
      >
        <Check className="h-4 w-4" aria-hidden />
        {pending ? 'Saving…' : `I’ve done these. Finish (+${reward} Gems)`}
      </button>
      {failed && <p role="alert" className="mt-2 text-body-sm">Could not confirm completion. Check your current assignment and try again.</p>}
    </div>
  )
}
