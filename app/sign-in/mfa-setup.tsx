'use client'

import { useActionState, type ReactNode } from 'react'
import { startMfaEnrollment, verifyMfaEnrollment, type MfaEnrollState } from './mfa-actions'
import { signInErrorMessage } from './errors'
import { SignInSubmit } from './submit'
import { groupKey } from './mfa-key'

// THE SETUP STEP'S MOVING PART (SEC-046). The authenticator is created by the person's own button press,
// one request, never by a page render: a render can run twice (a prefetch, the staff guard's redirect,
// a reload) and two setups in the same second clashed on Supabase's factor name (2026-11-30). The page
// around this (mfa-views.tsx) stays a server component; only the QR and the code form live here.

export function MfaSetupFlow({
  nextValue,
  alertId,
  codeField,
  initialError,
}: {
  nextValue: string
  alertId: string
  /** The six-digit field, drawn by the server view so both steps share one field. */
  codeField: ReactNode
  /** The error the page arrived with (a stale setup, a wrong code), shown until a new setup starts. */
  initialError: string | null
}) {
  const [state, start] = useActionState<MfaEnrollState, FormData>(startMfaEnrollment, null)
  const message = state && !state.ok ? signInErrorMessage(state.error) : state?.ok ? null : initialError

  if (!state?.ok) {
    return (
      <>
        {message && (
          <p id={alertId} role="alert" className="fqa-alert">
            {message}
          </p>
        )}
        <form action={start} className="fqa-form">
          {nextValue && <input type="hidden" name="next" value={nextValue} />}
          <SignInSubmit>Show my setup code</SignInSubmit>
        </form>
      </>
    )
  }

  return (
    <>
      <div className="fqa-qr">
        {/* eslint-disable-next-line @next/next/no-img-element -- an inline SVG data URI from Supabase; nothing to optimise */}
        <img src={state.qrCode} alt="QR code to add Frequency to your authenticator app" width={180} height={180} />
      </div>
      <details className="fqa-note">
        <summary>Can&rsquo;t scan it? Type this key instead</summary>
        <p className="fqa-small">
          In your app, choose &ldquo;Enter a setup key&rdquo;, name it Frequency and type these letters. The spaces
          don&rsquo;t matter.
        </p>
        <code className="fqa-key">{groupKey(state.secret)}</code>
        <p className="fqa-small">
          On the phone that has your app? <a href={state.uri}>Add it to your authenticator app</a>.
        </p>
      </details>
      <form action={verifyMfaEnrollment} className="fqa-form">
        <input type="hidden" name="factorId" value={state.factorId} />
        {nextValue && <input type="hidden" name="next" value={nextValue} />}
        {codeField}
        <SignInSubmit>Turn it on</SignInSubmit>
      </form>
    </>
  )
}
