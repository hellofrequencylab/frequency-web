'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { buttonClasses } from '@/components/ui/button'
import { adoptProgram } from './actions'

export function AdoptButton({ space, starter, name }: { space: string; starter: string; name: string }) {
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const router = useRouter()

  return (
    <div>
      <button
        type="button"
        disabled={pending}
        aria-label={`Open a private ${name} draft in this Space`}
        className={buttonClasses('primary', 'sm')}
        onClick={() => start(async () => {
          setError(null)
          try {
            const result = await adoptProgram(space, starter)
            if ('error' in result) setError(result.error)
            else router.push(result.href)
          } catch {
            setError('Could not open your draft. Please try again.')
          }
        })}
      >
        {pending ? 'Opening…' : 'Open private draft'}
      </button>
      {error && <p role="alert" className="mt-2 text-body-sm text-text">{error}</p>}
    </div>
  )
}
