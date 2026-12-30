'use client'

import { useActionState, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/field'
import { claimCardHandle } from './claim-action'

export function HandleForm({ profileId }: { profileId: string }) {
  const [value, setValue] = useState('')
  const [error, action, pending] = useActionState(claimCardHandle.bind(null, profileId), '')
  return (
    <form action={action} className="max-w-md space-y-4">
      <Field label="Choose your profile handle" error={error} hint="Use 3 to 30 letters, numbers or underscores.">
        <Input name="handle" autoCapitalize="none" autoCorrect="off" spellCheck={false}
          required minLength={3} maxLength={30} autoComplete="off" value={value}
          onChange={event => setValue(event.target.value)} readOnly={pending} aria-invalid={!!error} />
      </Field>
      <p className="text-body-sm text-muted">Your handle is part of your public profile address. Saving it opens your personal QR code here.</p>
      <Button type="submit" loading={pending} disabled={pending}>Save handle and show QR</Button>
    </form>
  )
}
