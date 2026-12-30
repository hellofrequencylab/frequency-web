import Link from 'next/link'
import { recoverCard } from '../apps/membership-card/recovery'
import { ChevronRight, Nfc, ScanLine } from 'lucide-react'
import { requireProfileId, getCallerProfile } from '@/lib/auth'
import { resolveQrStudio, type QrStudioConfig } from '@/lib/elements/qr-studio'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { shortLinkUrl } from '@/lib/qr/links'
import { renderStyledQrSvg } from '@/lib/qr/render-styled'
import { parseStyle, withMemberAvatar, type QrStyle } from '@/lib/qr/style'
import { ensureMemberCodes, type MemberCodePurpose } from '@/lib/qr/member-codes'
import { listMarketingTargets, MARKETING_CODE_LIMIT } from '@/lib/qr/marketing'
import { parseVcard } from '@/lib/vcard'
import { isGoogleWalletConfigured } from '@/lib/wallet/google'
import { loadRootSpaceId } from '@/lib/spaces/store'
import { MemberCodes, type MemberCodeCard } from './member-codes'
import { MarketingCodes, type MarketingCard } from './marketing-codes'
import { VcardEditor } from './vcard-editor'
import { loadEntryPoints } from '../entry-points/entry-points-data'
import { EntryPointsManager } from '../entry-points/entry-points-client'
import { updateMyVcard } from './actions'
import { FocusTemplate } from '@/components/templates'

export const dynamic = 'force-dynamic'

// Personal member surface: titled for the tab, kept out of the index.
export const metadata = { title: 'Your codes', robots: { index: false } }

// A member's personal codes hub. Everyone gets three editable codes (connect /
// referral / gift), provisioned on first visit, tied into The Quest (referral +
// gift award zaps) and built for personal outreach. All encode /q/<slug>, so scans
// are tracked and the design is editable without reprinting.
export default async function CodesPage() {
  const profileId = await requireProfileId()
  const supabase = await createClient()
  const { data: me, error } = await supabase
    .from('profiles')
    .select('handle, display_name, avatar_url, vcard')
    .eq('id', profileId)
    .maybeSingle()
  if (error || !me?.handle?.trim()) return recoverCard(profileId, '/codes', !!me && !error)

  const codes = await ensureMemberCodes(profileId, me.handle)

  const admin = createAdminClient()
  const { count: referralCount } = await admin
    .from('profiles')
    .select('id', { count: 'exact', head: true })
    .eq('referred_by_profile_id', profileId)

  // The qr-studio ELEMENT config (LIVE-066, mirrors the header pages' resolveHeaderElement call): which
  // design controls THIS member may use. Role-gated, so a plain member loses the editor-tier controls
  // (eye color, gradient, logo, frame) unless the operator lowers those tiers in /admin/elements.
  const caller = await getCallerProfile()
  const qrConfig = await resolveQrStudio({
    viewer: { communityRole: caller?.community_role ?? null, webRole: caller?.webRole ?? null },
  })

  const cards: MemberCodeCard[] = codes.map((c) => {
    const base = parseStyle(c.style)
    const url = shortLinkUrl(c.slug)
    // The personal `connect` code always centers the member's CURRENT profile pic, rounded; the
    // avatar is layered on for the rendered SVG only, so the editor below still tunes the base
    // design (and saving never bakes a soon-stale avatar URL into the stored style).
    const renderStyle: QrStyle =
      c.purpose === 'connect' ? withMemberAvatar(base, me.avatar_url) : base
    return {
      id: c.id,
      purpose: c.purpose as MemberCodePurpose,
      title: c.title,
      slug: c.slug,
      url,
      scans: c.scan_count,
      style: base,
      svg: renderStyledQrSvg(url, renderStyle, 220),
    }
  })

  return (
    <FocusTemplate
      width="wide"
      accent
      back={{ href: '/apps', label: 'My apps' }}
      title="Your codes"
      description="Your personal QR codes. Share them in person or in your outreach. Design each one, and watch the scans add up."
    >
      <div className="space-y-6">
        <MemberCodes cards={cards} referralCount={referralCount ?? 0} walletEnabled={isGoogleWalletConfigured()} qrConfig={qrConfig} />

        <VcardEditor config={parseVcard(me.vcard)} handle={me.handle} onSave={updateMyVcard} />

        {/* The door to the member card (LIVE-1282). Its contact face reads the Save contact fields above. */}
        <Link
          href="/crew/card"
          className="flex items-center gap-3 rounded-card border border-border bg-surface p-4 lift-1 press transition-[background-color,transform] hover:bg-surface-elevated motion-reduce:transition-none"
        >
          <Nfc className="h-5 w-5 shrink-0 text-primary-strong" aria-hidden />
          <span className="min-w-0 grow">
            <span className="block text-body-sm font-bold text-text">Your member card</span>
            <span className="block text-body-sm text-muted">
              Choose what a tap of your Frequency card opens. Its contact card uses the Save contact details above.
            </span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-muted" aria-hidden />
        </Link>

        <MarketingCodesSection profileId={profileId} qrConfig={qrConfig} />

        <EntryPointsSection profileId={profileId} />

        <div className="rounded-card border border-border bg-surface-elevated/50 p-4">
          <h2 className="flex items-center gap-2 text-body-sm font-bold text-text">
            <ScanLine className="w-4 h-4 text-primary-strong" /> Scanning a code
          </h2>
          <p className="mt-1 text-body-sm text-muted">
            Point your phone&apos;s camera at any Frequency QR (on a poster, plaque, or someone&apos;s
            screen) to connect, join, or send a Zap.
          </p>
        </div>
      </div>
    </FocusTemplate>
  )
}

// Up to MARKETING_CODE_LIMIT funnel codes pointing at a circle/event the member is
// promoting. Rendered as a child so its data load stays off the member-codes path.
//
// 🔴 FREE FOR ANY SIGNED-IN MEMBER (LIVE-221). This section used to render only for a
// paid viewer (`isPaidViewer()`), so a free member never saw the codes that bring
// people to what they host. The remaining limit is a QUANTITY every member shares
// (MARKETING_CODE_LIMIT), not a tier.
async function MarketingCodesSection({ profileId, qrConfig }: { profileId: string; qrConfig?: QrStudioConfig }) {
  const db = createAdminClient()
  // Personal marketing codes ONLY: owner-owned, purpose-null, and NOT tenant-scoped to a Space.
  // A Space code now stamps owner_profile_id (for scan attribution) AND space_id, so this list must
  // exclude space codes or a member who created one for their Space would see it in their personal
  // funnel list.
  //
  // SCAN-775: "personal" is the PLATFORM lane, which means the root Space OR a legacy null. The
  // qr_codes_default_space_id trigger stamps every null space_id with the root Space on insert, so a
  // null-only filter never matched a code created since 2026-07 and the list read 0/3 while the limit
  // in createMarketingCode (which reads the same scope) said the quota was full. Same shape as
  // lib/studio/campaigns.ts and lib/comms/support-chat.ts.
  const rootId = await loadRootSpaceId()
  let listQuery = db
    .from('qr_codes')
    .select('id, slug, title, target_url, scan_count, style')
    .eq('owner_profile_id', profileId)
    .is('purpose', null)
  listQuery = rootId ? listQuery.or(`space_id.is.null,space_id.eq.${rootId}`) : listQuery.is('space_id', null)
  const [{ data: rows }, targets] = await Promise.all([
    listQuery.order('created_at', { ascending: false }),
    listMarketingTargets(profileId),
  ])

  const cards: MarketingCard[] = (rows ?? []).map((r) => {
    const style = parseStyle(r.style)
    const url = shortLinkUrl(r.slug)
    return {
      id: r.id,
      title: r.title,
      slug: r.slug,
      url,
      targetPath: r.target_url ?? '',
      scans: r.scan_count,
      style,
      svg: renderStyledQrSvg(url, style, 200),
    }
  })

  return <MarketingCodes cards={cards} targets={targets} limit={MARKETING_CODE_LIMIT} qrConfig={qrConfig} />
}

// Entry points live here now (LIVE-3681, feature consolidation Wave A): they were a second personal
// codes page at /entry-points doing the same job (a branded QR + short link that credits you), so a
// member had two screens for one job. /entry-points 308s to this section; the operator door at
// /admin/entry-points keeps its own shell over the same reads.
async function EntryPointsSection({ profileId }: { profileId: string }) {
  const { cards, templates, destinationGroups, totalScans, signups } = await loadEntryPoints(profileId)
  return (
    <section id="entry-points" aria-labelledby="entry-points-heading" className="space-y-3 scroll-mt-24">
      <div>
        <h2 id="entry-points-heading" className="text-body font-bold text-text">Entry points</h2>
        <p className="text-body-sm text-muted">
          Pick a template, name it, and get a QR code plus a short link. Every signup it brings in credits you.
          {cards.length > 0 ? ` ${totalScans} ${totalScans === 1 ? 'scan' : 'scans'}, ${signups} ${signups === 1 ? 'signup' : 'signups'} so far.` : ''}
        </p>
      </div>
      <EntryPointsManager cards={cards} destinationGroups={destinationGroups} templates={templates} />
    </section>
  )
}
