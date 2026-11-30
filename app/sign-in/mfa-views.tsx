import { AuthFrame } from '@/components/frequency/auth/auth-frame'
import { Field, Input } from '@/components/ui/field'
import { verifyMfaCode } from './mfa-actions'
import { SignInSubmit } from './submit'
import { MfaSetupFlow } from './mfa-setup'

// THE TWO-STEP STEPS OF /sign-in (SEC-046): enter the code from an authenticator app, and set one up.
// Steps of the one sign-in page (`?step=mfa|mfa-setup`), like the password steps, because a new page
// route would grow the bare-page count (check:templates). page.tsx decides who sees which.

const ALERT_ID = 'sign-in-error'

function Alert({ message }: { message: string | null }) {
  return message ? (
    <p id={ALERT_ID} role="alert" className="fqa-alert">
      {message}
    </p>
  ) : null
}

function CodeField({ describedBy }: { describedBy?: string }) {
  return (
    <Field label="Six-digit code">
      <Input
        name="code"
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9 ]{6,7}"
        maxLength={7}
        required
        autoFocus
        placeholder="123 456"
        aria-describedby={describedBy}
      />
    </Field>
  )
}

function NotYou() {
  return (
    // The existing POST-only sign-out route (app/auth/signout/route.ts): a way out for someone who
    // reached this step on a shared device, or signed in with the wrong account.
    <form action="/auth/signout" method="post" className="fqa-form">
      <SignInSubmit variant="secondary">Sign out</SignInSubmit>
    </form>
  )
}

/** The code step: a signed-in person with a verified authenticator, opening something that needs it. */
export function MfaCodeView({ errorMessage, nextValue }: { errorMessage: string | null; nextValue: string }) {
  return (
    <AuthFrame
      kicker="Two-step check"
      title="Enter your code"
      lead="Open your authenticator app and enter the six-digit code for Frequency."
      after={
        <p className="fqa-small">
          Lost your phone? Ask another admin to reset your two-step code, then set it up again.
        </p>
      }
    >
      <Alert message={errorMessage} />
      <form action={verifyMfaCode} className="fqa-form">
        {nextValue && <input type="hidden" name="next" value={nextValue} />}
        <CodeField describedBy={errorMessage ? ALERT_ID : undefined} />
        <SignInSubmit>Continue</SignInSubmit>
      </form>
      <NotYou />
    </AuthFrame>
  )
}

/** The setup step: press the button to create the authenticator, scan the QR (or type the key), then
 *  prove it with the first code. Nothing is created while this page renders (see mfa-setup.tsx). */
export function MfaSetupView({ errorMessage, nextValue }: { errorMessage: string | null; nextValue: string }) {
  return (
    <AuthFrame
      kicker="Required for staff"
      title="Set up a two-step code"
      lead="Open an authenticator app (your iPhone's Passwords app, Google Authenticator, 1Password or Authy). Press the button, scan the code from inside the app, then enter the six-digit code it shows."
      after={
        <p className="fqa-small">
          Scanning with the Camera app only shows an otpauth:// link. Scan from inside the authenticator app
          instead. Pressing the button again makes a new code, so finish in one go.
        </p>
      }
    >
      <MfaSetupFlow
        nextValue={nextValue}
        alertId={ALERT_ID}
        initialError={errorMessage}
        codeField={<CodeField />}
      />
      <NotYou />
    </AuthFrame>
  )
}
