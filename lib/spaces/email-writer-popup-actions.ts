'use server'

import { fail, ok, type ActionResult } from '@/lib/action-result'
import { resolveEmailApp } from '@/lib/spaces/email-app'
import { loadEmailWriterProps, type EmailWriterProps } from '@/lib/spaces/email-writer-props'

// THE CONTACT PANEL'S EMAIL POPUP (EMAIL-244). Message Member makes a draft aimed at one person (the existing
// start actions), then this reads that draft the way the Email app's write page does, so the popup opens the same
// writer with the same blocks, Style controls, checks and Review. The Space comes from the slug and the app gate
// (owner or staff, plan not locked) is checked again here; the client never supplies the email's contents.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function openEmailWriterPopup(slug: string, id: string): Promise<ActionResult<EmailWriterProps>> {
  if (typeof slug !== 'string' || slug.length > 120 || !UUID.test(id)) return fail('That email could not be found.')
  const app = await resolveEmailApp(slug)
  if (!app) return fail('That email could not be found.')
  if (app.locked) return fail('Email is not on for this Space yet. Email settings say why.')
  if (app.readOnly) return fail('You can read this Space\'s emails but not write them.')
  const read = await loadEmailWriterProps(app, id)
  if (read.kind === 'failed') return fail('We could not load this email. Try again in a moment.')
  if (read.kind === 'not-editable') return fail('This email has already gone out.')
  return ok(read.props)
}
