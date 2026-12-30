import Link from 'next/link'
import { recoverCard } from './recovery'
import { FocusTemplate } from '@/components/templates'
import { ProfileQrCard } from '@/components/settings/profile-qr-card'
import { MyCardSection } from '@/components/member-cards/my-card-section'
import { requireProfileId } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { memberCardsEnabled } from '@/lib/member-cards/store'
import { ensureMemberCodes } from '@/lib/qr/member-codes'
import { renderStyledQrSvg } from '@/lib/qr/render-styled'
import { parseStyle, withMemberAvatar } from '@/lib/qr/style'
import { shortLinkUrl } from '@/lib/qr/links'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Membership Card', robots: { index: false, follow: false } }

export default async function MembershipCardPage() {
  const profileId = await requireProfileId()
  const supabase = await createClient()
  const { data: me, error } = await supabase.from('profiles').select('handle, display_name, avatar_url')
    .eq('id', profileId).maybeSingle()
  if (error || !me?.handle?.trim()) return recoverCard(profileId, '/apps/membership-card', !!me && !error)
  const codes = await ensureMemberCodes(profileId, me.handle)
  const connect = codes.find(code => code.purpose === 'connect')
  const link = connect ? shortLinkUrl(connect.slug) : ''
  const svg = connect && renderStyledQrSvg(link, withMemberAvatar(parseStyle(connect.style), me.avatar_url), 320)

  return <FocusTemplate width="wide" back={{ href: '/apps', label: 'My apps' }} title="Membership Card" accent
    eyebrow={me.display_name || me.handle} description="Show your personal QR or tap your NFC card. Each has its own destination.">
    <div className="space-y-8">
      <section aria-label="Virtual card" className="space-y-4">
        <h2 className="font-display text-lead text-text">Virtual card</h2>
        {connect && svg ? <ProfileQrCard svg={svg} link={link} codeId={connect.id} />
          : <Link className="text-primary underline" href="/codes">Open your codes to retry</Link>}
      </section>
      <details className="rounded-card bg-surface-elevated px-5 py-3 sm:px-7">
        <summary className="cursor-pointer py-3 font-display text-lead text-text">Physical NFC card</summary>
        <p className="mb-5 mt-1 max-w-prose text-body-sm leading-relaxed text-muted">Choose what opens on tap, check activity or pause a lost card. Your profile QR stays available.</p>
        {memberCardsEnabled() ? <MyCardSection profileId={profileId} />
          : <p className="text-body-sm text-muted">Physical cards are currently unavailable.</p>}
      </details>
    </div>
  </FocusTemplate>
}
