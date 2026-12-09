// The three emails Supabase Auth sends before anyone has an account (SCAN-1372): the sign-up confirm, the
// sign-in link and the password reset. Supabase renders them from its own dashboard, so until now their copy
// lived nowhere a reviewer could read it. This module is the source: it builds each one with the same shell
// every other Frequency email uses (lib/email.ts), and supabase/templates/*.html are its checked-in output
// (auth-email-templates.test.ts fails when they drift). Deploy is still a paste into the Supabase dashboard,
// Authentication, Emails (docs/RUNBOOKS.md), because config.toml only drives a local stack.
//
// The hero is pinned (hero: 0) so the output is the same on every build. `{{ .ConfirmationURL }}` is Supabase's Go template variable. It carries the PKCE redirect that
// /auth/callback exchanges, so the links work the same as the dashboard's defaults.
import { EMAIL_H1, EMAIL_INK, EMAIL_MUTED, EMAIL_P, EMAIL_RULE, emailButton, emailShell } from '@/lib/email'

type AuthTemplate = { file: string; subject: string; html: string }

const LINK = '{{ .ConfirmationURL }}'
/** The same email's one-time code (LIVE-3272). A link opened in another browser (a mail app, Instagram's
 *  webview) lands signed in THERE, not on the page that asked; 5 of 28 beta accounts never got past it. The
 *  code is typed back on the page that is still open (app/sign-in/code-actions.ts verifies it). */
const CODE = '{{ .Token }}'
const FOOTER = { text: 'You are getting this because this address was entered on Frequency.', unsubscribe: false }

function body(input: { heading: string; lead: string; button: string; ignore: string; code?: string }): string {
  const p = `${EMAIL_P}color:${EMAIL_INK};`
  const muted = `${EMAIL_P}font-size:13px;color:${EMAIL_MUTED};`
  const code = input.code
    ? `
    <p data-fq="fq-p" style="${p}margin-bottom:8px;">${input.code}</p>
    <p data-fq="fq-code" style="${EMAIL_P}font-size:28px;font-weight:700;letter-spacing:6px;color:${EMAIL_INK};margin:0 0 28px;">${CODE}</p>`
    : ''
  return `
    <h1 data-fq="fq-h1" style="${EMAIL_H1}">${input.heading}</h1>
    <p data-fq="fq-p" style="${p}">${input.lead}</p>
    <p style="margin:0 0 28px;">
      ${emailButton(input.button, LINK)}
    </p>${code}
    <p data-fq="fq-muted" style="${muted}">
      If the button doesn't work, paste this into your browser:<br>
      <a href="${LINK}" style="color:${EMAIL_MUTED};overflow-wrap:anywhere;word-break:break-all;">${LINK}</a>
    </p>
    <hr data-fq="fq-rule" style="border:none;border-top:1px solid ${EMAIL_RULE};margin:28px 0;">
    <p data-fq="fq-muted" style="${muted}margin-bottom:0;">${input.ignore}</p>
  `
}

/** Every auth email, in the order config.toml lists them. Pure: the same input always builds the same HTML. */
export function authEmailTemplates(): AuthTemplate[] {
  return [
    {
      file: 'confirmation.html',
      subject: 'Confirm your email for Frequency',
      html: emailShell(
        body({
          heading: 'One quick step.',
          lead: 'Confirm this email and your Frequency account is ready to go.',
          button: 'Confirm my email',
          code: 'On a different phone or browser? Type this code on the page you signed up on:',
          ignore: "Didn't sign up? You can ignore this email. No account is made without this click.",
        }),
        FOOTER,
        { title: 'Confirm your email', preheader: 'Confirm your email to finish signing up.', hero: 0 },
      ),
    },
    {
      file: 'magic_link.html',
      subject: 'Your sign-in link for Frequency',
      html: emailShell(
        body({
          heading: "Here's your sign-in link.",
          lead: 'Tap the button to sign in to Frequency. The link and the code work once.',
          button: 'Sign in',
          code: 'On a different phone or browser? Type this code on the sign-in page:',
          ignore: "Didn't ask for this? You can ignore this email. Nobody gets in without this link.",
        }),
        FOOTER,
        { title: 'Sign in to Frequency', preheader: 'Your one-time sign-in link.', hero: 0 },
      ),
    },
    {
      file: 'recovery.html',
      subject: 'Reset your Frequency password',
      html: emailShell(
        body({
          heading: "Let's get you back in.",
          lead: 'Tap the button to choose a new password for Frequency.',
          button: 'Choose a new password',
          ignore: "Didn't ask to reset it? Ignore this email and your password stays the same.",
        }),
        FOOTER,
        { title: 'Reset your password', preheader: 'Choose a new password.', hero: 0 },
      ),
    },
  ]
}
