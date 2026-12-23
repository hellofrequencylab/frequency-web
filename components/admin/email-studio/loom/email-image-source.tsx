'use client'

import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { listEmailLoomImages, uploadEmailLoomImage, type LoomImagePick } from '@/lib/email-studio/loom-actions'
import { listSpaceEmailImages, uploadSpaceEmailImage } from '@/lib/spaces/email-images'

// WHERE THE EMAIL CANVAS GETS ITS PHOTOS. The Email Studio reads and fills Frequency's own library, behind
// the platform marketer gate. A Space's email editor is the same canvas, but its owner is not platform
// staff, so that gate refused every photo they tried to add. Wrapping the editor in SpaceEmailImages points
// the photo popup at the Space's own Loom, behind the Space's own editor gate.

export interface EmailImageSource {
  list: (query?: string) => Promise<LoomImagePick[]>
  upload: (formData: FormData) => Promise<{ url: string; id: string } | { error: string }>
}

const STUDIO: EmailImageSource = {
  list: (query) => listEmailLoomImages(query),
  upload: (formData) => uploadEmailLoomImage(formData),
}

const Source = createContext<EmailImageSource>(STUDIO)

export function useEmailImageSource(): EmailImageSource {
  return useContext(Source)
}

export function SpaceEmailImages({ spaceId, children }: { spaceId: string; children: ReactNode }) {
  const source = useMemo<EmailImageSource>(
    () => ({
      list: (query) => listSpaceEmailImages(spaceId, query),
      upload: (formData) => uploadSpaceEmailImage(spaceId, formData),
    }),
    [spaceId],
  )
  return <Source.Provider value={source}>{children}</Source.Provider>
}
