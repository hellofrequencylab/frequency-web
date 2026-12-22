'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { SITE_DESIGN } from '@/lib/theme/design'
import { Button } from '@/components/ui/button'

// After sending the magic link there's nothing more to do on this page, so we offer
// a way back home — an immediate button plus a gentle visible countdown that returns
// the visitor automatically (they're heading to their inbox anyway).
const REDIRECT_SECONDS = 15

/** `auto={false}` keeps the button and drops the countdown: a page with a code box (LIVE-3272) must not
 *  leave while the person is in their mail app copying the code. */
export function ReturnHome({ auto = true }: { auto?: boolean } = {}) {
  const router = useRouter()
  const [remaining, setRemaining] = useState(REDIRECT_SECONDS)

  useEffect(() => {
    if (!auto) return
    if (remaining <= 0) {
      router.push('/')
      return
    }
    const t = setTimeout(() => setRemaining((s) => s - 1), 1000)
    return () => clearTimeout(t)
  }, [auto, remaining, router])

  // FREQUENCY (ADR-1737, build-time): the kit's quiet pill and small print; the countdown is the same.
  if (SITE_DESIGN === 'frequency') {
    return (
      <div className="fqa-head">
        <button type="button" onClick={() => router.push('/')} className="btn">
          <ArrowLeft aria-hidden="true" />
          Back to home
        </button>
        {auto && (
          <p className="fqa-small" aria-live="polite">
            Returning home in {remaining}s…
          </p>
        )}
      </div>
    )
  }

  return (
    <div className="flex flex-col items-center gap-2">
      <Button
        onClick={() => router.push('/')}
        variant="secondary" size="sm"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to home
      </Button>
      {auto && (
        <p className="text-meta text-subtle" aria-live="polite">
          Returning home in {remaining}s…
        </p>
      )}
    </div>
  )
}
