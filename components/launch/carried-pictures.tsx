'use client'

// THEIR OWN PICTURES, SENT ONCE THE SPACE EXISTS (LIVE-3346). The builder kept the visitor's own cover, logo and host
// photo in this browser (lib/create-space/uploads.ts) because there was no account yet. The Spotlight step's published
// page mounts this once: it sends each picture they chose to use, one per call, and forgets it once it has landed.
// Renders nothing; a private window with no stored files simply keeps the kit's pictures.

import { useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { clearUpload, getUploads } from '@/lib/create-space/uploads'
import { saveCarriedPictureAction } from '@/lib/launch/actions'

export function CarriedPictures({ kinds }: { kinds: ('cover' | 'logo' | 'profile')[] }) {
  const router = useRouter()
  const sent = useRef(false)
  useEffect(() => {
    if (sent.current || kinds.length === 0) return
    sent.current = true
    void (async () => {
      const files = await getUploads()
      let landed = false
      for (const kind of kinds) {
        const blob = files[kind]
        if (!blob) continue
        const form = new FormData()
        form.set('kind', kind)
        form.set('file', new File([blob], `${kind}`, { type: blob.type }))
        const res = await saveCarriedPictureAction(form).catch(() => null)
        if (res && 'data' in res) {
          await clearUpload(kind)
          if (!res.data.kept) landed = true
        }
      }
      if (landed) router.refresh()
    })()
  }, [kinds, router])
  return null
}
