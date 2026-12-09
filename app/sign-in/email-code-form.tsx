'use client'

import { useActionState, useId } from 'react'
import { Field, Input } from '@/components/ui/field'
import { signInWithEmailCode } from './actions'
import { SignInSubmit } from './submit'

// THE CODE BOX (LIVE-3272). The sign-in and sign-up emails carry a six-digit code beside the link, for the
// person who opened the email somewhere other than the page that asked (a phone's mail app, while the form
// is in Instagram's webview or on a laptop). Typing it here signs this page in. Two homes: the "check your
// email" page after a magic link (/sign-in/confirm) and the beta entry's last step (/join), which passes
// the address it just sent to. Without one, the action reads the address the send stashed (CODE_EMAIL_COOKIE).
export function EmailCodeForm({
  email,
  look = 'auth',
}: {
  /** The address the code went to. Omitted on /sign-in/confirm, where the server action reads the cookie. */
  email?: string
  /** `auth` draws the sign-in frame's classes; `join` the beta entry's. */
  look?: 'auth' | 'join'
}) {
  const [state, submit] = useActionState(signInWithEmailCode, null)
  const alertId = useId()
  return (
    <form action={submit} className={look === 'join' ? 'jx-f' : 'fqa-form'}>
      {email && <input type="hidden" name="email" value={email} />}
      {state?.error && (
        <p id={alertId} role="alert" className={look === 'join' ? 'jx-err' : 'fqa-alert'}>
          {state.error}
        </p>
      )}
      <Field label="Or type the code from the email">
        <Input
          name="code"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 ]{6,11}"
          maxLength={11}
          required
          placeholder="123456"
          aria-describedby={state?.error ? alertId : undefined}
        />
      </Field>
      <SignInSubmit variant="secondary">Sign in with the code</SignInSubmit>
    </form>
  )
}
