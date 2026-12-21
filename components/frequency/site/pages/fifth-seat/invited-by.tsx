import type { SeatPersonCard } from '@/lib/fifth-seat/core'

/** Who invited you, shown when the page is opened on a personal link. Seam: package FS-05 fills this in. */
export function InvitedBy({ inviter }: { inviter: SeatPersonCard }) {
  void inviter
  return null
}
