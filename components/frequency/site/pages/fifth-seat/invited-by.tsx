import Image from 'next/image'
import type { SeatPersonCard } from '@/lib/fifth-seat/core'
import { avatarFocusStyle, avatarSrc } from '@/lib/images/avatar-focus'
import { safeImageSrc } from '@/lib/safe-image-src'
import { getInitials } from '@/lib/utils'

// WHO INVITED YOU (LIVE-4601). One small block near the top of the page: a face, a name, and the invitation
// in the inviter's own voice.
//
// It shows what the card carries and nothing else: the name, the photo, and the handle only when there is no
// name to show. The name is not a link. A member profile sits behind sign-in, and this block is read by
// people who have no account yet, so a link would only lead them to a sign-in wall.
//
// The line is written around the inviter. It never says "he", "she" or "they", because nothing here knows.
// It also reads true in every state the page shows it in: before a person reserves, and after, when it names
// the inviter their seat already stores.

/** The photo's size as asked of the image optimizer: twice a 48px circle. The page's own styles set the painted size. */
const AVATAR_PX = 96

/** Who invited you, shown when the page is opened on a personal link. */
export function InvitedBy({ inviter }: { inviter: SeatPersonCard }) {
  const name = inviter.name.trim()
  const handle = inviter.handle.trim()
  const who = name || (handle ? `@${handle}` : '')
  if (!who) return null
  // A stored photo address is data, so it passes the site's image allowlist first. Anything else gets the initials.
  const photo = inviter.avatarUrl ? safeImageSrc(avatarSrc(inviter.avatarUrl)) : null
  return (
    <div className="fst-card">
      <p className="fst-person">
        {photo ? (
          <Image className="fst-avatar" src={photo} alt="" width={AVATAR_PX} height={AVATAR_PX} style={avatarFocusStyle(inviter.avatarUrl)} />
        ) : (
          <span className="fst-avatar" aria-hidden="true">
            {getInitials(name || handle)}
          </span>
        )}
        <span>
          <b>{who}</b> says: sit next to me.
        </span>
      </p>
    </div>
  )
}
