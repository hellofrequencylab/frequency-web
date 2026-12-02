'use client'

// The browser half of the direct recording upload (LIVE-2682, see lib/page-editor/loom-field-actions.ts).
// Ask for a signed URL, send the file straight to storage, then let the server file it as a Recording. The
// file never passes through a server action, so its size is bounded by the bucket (500 MB), not by
// Vercel's 4.5 MB request cap.

import { createClient } from '@/lib/supabase/client'
import { startRecordingUpload, finishRecordingUpload } from '@/lib/page-editor/loom-field-actions'
import type { Recording } from '@/lib/airwaves/types'

export async function uploadRecordingFile(
  slug: string,
  file: File,
  title?: string,
): Promise<{ ok: true; value: Recording } | { ok: false; error: string }> {
  const type = file.type || ''
  const ticket = await startRecordingUpload(slug, { name: file.name, type, size: file.size })
  if (!ticket.ok) return ticket

  const { error } = await createClient()
    .storage.from(ticket.value.bucket)
    .uploadToSignedUrl(ticket.value.path, ticket.value.token, file, { contentType: type, upsert: false })
  if (error) return { ok: false, error: 'The upload did not go through. Check your connection and try again.' }

  return finishRecordingUpload(slug, { path: ticket.value.path, name: file.name, type, title })
}
