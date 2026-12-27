'use client'

// Save an edited picture as a NEW Loom image (LIVE-4870), through the same server action the Loom picker
// uploads with (or the scoped override a host provides). The original is never overwritten, so every page
// already using it keeps it. Returns the new image's url + id, or an error line to show in the editor.

import { useCallback } from 'react'
import { useLoomPickerActions } from '@/components/loom/picker-actions-context'
import { uploadLoomImage } from '@/lib/loom/picker-actions'
import { prepareImageForUpload, SERVER_MAX_BYTES } from '@/lib/library/image-shrink'
import { appendImageDescriptor, describeImage } from '@/lib/library/image-describe'

export type LoomEditUpload = (file: File) => Promise<{ url: string; id: string } | { error: string }>

export function useLoomEditUpload(scopeKey?: string): LoomEditUpload {
  const scoped = useLoomPickerActions()
  const upload = scoped?.upload ?? uploadLoomImage
  return useCallback(
    async (raw: File) => {
      const prepared = await prepareImageForUpload(raw)
      if ('error' in prepared) return { error: prepared.error }
      if (prepared.file.size > SERVER_MAX_BYTES) {
        return { error: 'That edit is too large to save. Crop it smaller and try again.' }
      }
      const fd = new FormData()
      fd.append('file', prepared.file)
      appendImageDescriptor(fd, await describeImage(raw))
      try {
        return await upload(scopeKey ?? 'mine', fd)
      } catch {
        return { error: 'That edit did not save. Try again in a moment.' }
      }
    },
    [upload, scopeKey],
  )
}
