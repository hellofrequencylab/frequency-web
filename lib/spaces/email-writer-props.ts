import 'server-only'

import { envFlag } from '@/lib/env/string'
import type { EmailAppContext } from '@/lib/spaces/email-app'
import { loadEmailForEditor } from '@/lib/spaces/email-editor'
import { audienceWords } from '@/lib/spaces/email-editor-core'
import { emailEditorPaint, spaceEmailBrand } from '@/lib/spaces/email-colors'
import { countSpaceAudience } from '@/lib/spaces/campaigns-actions'
import { isPlatformSpace, loadPlatformReview } from '@/lib/spaces/platform-email'
import type { EditorInput } from '@/components/frequency/email/use-email-editor'
import type { EditorBrand } from '@/components/frequency/email/editor'

// ONE EMAIL AS THE WRITER OPENS IT (EMAIL-244). The Email app's write page (/email/write/<id>) and the contact
// panel's email popup (Message Member on People and Messages > Contacts) both open the same writer on the same
// read, so the popup is the writer itself, never a second composer.

export type EmailWriterProps = EditorInput & {
  brand: EditorBrand
  audience: { label: string; count: number | null }
  veraOn: boolean
}

export type EmailWriterRead = { kind: 'ok'; props: EmailWriterProps } | { kind: 'failed' } | { kind: 'not-editable' }

/** Read one email for the writer. `failed` when the read breaks (the page draws "We could not load this email");
 *  `not-editable` when it has gone out or is scheduled (the page opens the Emails list instead). */
export async function loadEmailWriterProps(app: EmailAppContext, id: string): Promise<EmailWriterRead> {
  const { space, readOnly } = app
  const email = await loadEmailForEditor(space.id, id).catch(() => null)
  if (!email) return { kind: 'failed' }
  if (!email.editable && !readOnly) return { kind: 'not-editable' }
  // EMAIL-232: Frequency's own emails go to a platform list (EMAIL-200), so To names that list and its reach, the
  // same words and number Review shows, never the root Space's own contacts.
  const platform = await isPlatformSpace(space.id)
  const root = platform && !readOnly ? await loadPlatformReview(space.id, email.id).catch(() => null) : null
  const count = readOnly ? null : root ? root.summary.eligible : await countSpaceAudience(space.id, email.filter).catch(() => null)
  const toLabel = root ? root.label : audienceWords(email.filter)
  const brand = spaceEmailBrand(space)
  return {
    kind: 'ok',
    props: {
      spaceId: space.id,
      slug: space.slug,
      id: email.id,
      subject: email.subject,
      preheader: email.preheader,
      look: email.look,
      blocks: email.blocks,
      bench: email.bench,
      readOnly: readOnly || !email.editable,
      brand: { name: space.brandName ?? space.name, logo: brand.logoUrl ?? null, address: brand.address ?? null, paint: emailEditorPaint(brand) },
      audience: { label: toLabel, count: typeof count === 'number' ? count : null },
      veraOn: envFlag('EMAIL_VERA_COMPOSE_ENABLED') && envFlag('EMAIL_DESIGNER_VERA_ENABLED'),
    },
  }
}
