'use client'

import { useState } from 'react'
import { Eye } from 'lucide-react'
import type { Walkthrough } from '@/lib/walkthroughs'
import { WalkthroughLightbox } from '@/components/walkthroughs/walkthrough-lightbox'
import { Button } from '@/components/ui/button'

// Operator preview of a role-promotion tour on /pages/sequences. Opens the SAME
// member-facing lightbox the member sees, in previewOnly mode so finishing doesn't
// record completion or pay zaps for the operator. Reuses the shipped renderer so the
// preview can never drift from what the member gets.

export function RolePromotionPreview({ walkthrough }: { walkthrough: Walkthrough }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button
        type="button"
        onClick={() => setOpen(true)}
        variant="secondary" size="xs" className="mt-3 self-start"
      >
        <Eye className="h-3.5 w-3.5" aria-hidden /> Preview
      </Button>
      {open && (
        <WalkthroughLightbox walkthrough={walkthrough} previewOnly onClose={() => setOpen(false)} />
      )}
    </>
  )
}
