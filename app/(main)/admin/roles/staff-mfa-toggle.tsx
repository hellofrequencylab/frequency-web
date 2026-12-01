'use client'

import { useState, useTransition } from 'react'
import { Toggle } from '@/components/admin/toggle'
import { setStaffMfaRequired } from './security-actions'

// The on/off switch for staff two-step codes (platform_settings.staff_mfa_required). Autosaves and
// reverts on error, like the other Settings toggles (ADR-233 §5).
export function StaffMfaToggle({ required }: { required: boolean }) {
  const [on, setOn] = useState(required)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  function toggle() {
    const next = !on
    setOn(next)
    setError(null)
    setSaved(false)
    startTransition(async () => {
      try {
        await setStaffMfaRequired(next)
        setSaved(true)
        setTimeout(() => setSaved(false), 2000)
      } catch (e) {
        setOn(!next)
        setError(e instanceof Error ? e.message : 'Could not save.')
      }
    })
  }

  return (
    <div>
      <div className="flex items-center justify-between gap-4">
        <span className={`text-body-sm font-semibold ${on ? 'text-success' : 'text-subtle'}`}>
          {on ? 'Required' : 'Off'}
        </span>
        <Toggle
          checked={on}
          onChange={toggle}
          ariaLabel="Require two-step codes for staff"
          disabled={isPending}
          saveState={isPending ? 'saving' : saved ? 'saved' : 'idle'}
        />
      </div>
      {on && (
        <p className="mt-2 text-meta text-muted">
          Staff without an authenticator app will be asked to set one up next time they open admin.
        </p>
      )}
      {error && <p className="mt-2 text-body-sm text-danger">{error}</p>}
    </div>
  )
}
