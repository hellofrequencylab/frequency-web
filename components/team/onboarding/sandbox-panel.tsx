'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { ArrowUpRight, Box, RotateCcw } from 'lucide-react'
import { Button, buttonClasses } from '@/components/ui/button'
import { makeMySandbox, resetMySandbox } from '@/lib/spaces/sandbox-maker'

// TEAM ONBOARDING task A7 (LIVE-3783): the one tap that makes a teammate's private practice Space, and the reset
// that puts its fake people, events and messages back. Shown under the A7 lesson by TaskPanel. Nothing here sends
// anything; the sample import files are plain downloads of made-up people on example.test.
export function SandboxPanel({ sandboxSlug }: { sandboxSlug: string | null }) {
  const [slug, setSlug] = useState(sandboxSlug)
  const [note, setNote] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  function run(which: 'make' | 'reset') {
    setError(null)
    setNote(null)
    start(async () => {
      const res = which === 'make' ? await makeMySandbox() : await resetMySandbox()
      if (!res.ok) return setError(res.error)
      setSlug(res.slug)
      setNote(which === 'make' ? 'Your sandbox is ready.' : 'Your sandbox samples are back to how they started.')
    })
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {slug ? (
          <>
            <Link href={`/spaces/${slug}`} target="_blank" rel="noopener" className={buttonClasses('primary', 'sm')}>
              <Box className="h-4 w-4" aria-hidden /> Open my sandbox
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
            <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={() => run('reset')}>
              <RotateCcw className="h-4 w-4" aria-hidden /> {pending ? 'Resetting…' : 'Reset the samples'}
            </Button>
          </>
        ) : (
          <Button type="button" variant="primary" size="sm" disabled={pending} onClick={() => run('make')}>
            <Box className="h-4 w-4" aria-hidden /> {pending ? 'Making your sandbox…' : 'Make my sandbox'}
          </Button>
        )}
      </div>
      <p className="text-body-sm text-muted">
        Practice people for imports:{' '}
        <a href="/team-onboarding/sample-contacts-clean.csv" download className="font-semibold text-primary-strong underline-offset-2 hover:underline">clean file</a>
        {' and '}
        <a href="/team-onboarding/sample-contacts-messy.csv" download className="font-semibold text-primary-strong underline-offset-2 hover:underline">messy file</a>.
      </p>
      {note && <p role="status" className="text-body-sm text-text">{note}</p>}
      {error && (
        <p role="alert" className="mu-err">
          {error}
        </p>
      )}
    </div>
  )
}
