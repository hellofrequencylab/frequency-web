import { notFound } from 'next/navigation'
import Link from 'next/link'
import { ExternalLink } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { FocusTemplate } from '@/components/templates'
import { ensureMemberCodes } from '@/lib/qr/member-codes'
import { renderStyledQrSvg } from '@/lib/qr/render-styled'
import { parseStyle } from '@/lib/qr/style'
import { shortLinkUrl } from '@/lib/qr/links'
import { ProfileForm } from './profile-form'
import { ProfileQrCard } from '@/components/settings/profile-qr-card'
import { readSpotlightEnabled, readSpotlightPublished } from '@/lib/profile/spotlight-flags'
import { readProfileHeaderFocus, readProfileAvatarFocus, readProfileOverlayStyle, readProfileOverlayColor } from '@/lib/profile/header-focus'
import { avatarSrc } from '@/lib/images/avatar-focus'
import { loadLibraryAssetUrls } from '@/lib/library/asset-urls'
import { columnImageUrl } from '@/lib/library/column-image'
import { getProfileCapabilities } from '@/lib/core/load-capabilities'
import { resolveTierTeaseGate } from '@/lib/pricing/tease-gate'
import { getOnboardingStatus } from '@/lib/onboarding/status'
import { ProfileActivationWelcome } from '@/components/settings/profile-activation-welcome'
import { LocationTimezoneCard } from '@/components/settings/location-timezone-card'
import { EmailSignatureCard } from '@/components/settings/email-signature-card'
import { defaultSignature } from '@/lib/comms/signature'

export const metadata = { title: 'Edit profile' }

export default async function ProfileSettingsPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) notFound()

  const { data: profile } = await supabase
    .from('profiles')
    .select('id, display_name, handle, bio, avatar_url, phone, city, website, meta, profile_theme, home_timezone, email_signature, header_image_url, header_image_asset_id')
    .eq('auth_user_id', user.id)
    .maybeSingle()

  if (!profile) notFound()

  // Spotlight (opt-in public mini-site) flags — derived server-side; the raw meta
  // blob never reaches the client form.
  const spotlightEnabled = readSpotlightEnabled((profile as { meta?: unknown }).meta)
  const spotlightPublished = readSpotlightPublished((profile as { meta?: unknown }).meta)
  // Can this member turn their OWN Spotlight on? Crew+ self-serve (ADR-431) — the
  // capability is the law, re-checked in the action too.
  const canEnableSpotlight = (await getProfileCapabilities(profile.id as string)).has('spotlight.enable')

  // The member's personal connect code (provisioned on first need) → a styled QR
  // generator, linked to this account, right here in Edit Profile.
  const codes = profile.handle ? await ensureMemberCodes(profile.id as string, profile.handle as string) : []
  const connect = codes[0]
  const qrLink = connect ? shortLinkUrl(connect.slug) : ''
  const qrSvg = connect ? renderStyledQrSvg(qrLink, parseStyle(connect.style), 320) : null

  const live = await loadLibraryAssetUrls([profile.header_image_asset_id])
  const headerImageUrl = columnImageUrl(profile.header_image_url, profile.header_image_asset_id, live) ?? ''

  // First-visit orientation: members often land here straight from the "Add a photo"
  // activation step, so surface where they are in getting set up (same status the feed
  // guide reads) and point at the next thing. Returns null once activation is complete.
  const onboarding = await getOnboardingStatus(profile.id as string)

  // Phase E upsell tease gate (ADR-466): at the share-your-QR success moment, tease QR Studio (more
  // styled codes, tracking) — ONLY when billing is live AND the caller is below Crew. Dormant while OFF.
  const studioTease = await resolveTierTeaseGate('crew')

  return (
    <FocusTemplate
      title="Edit profile"
      description="Update your display name, handle, photo, and personal contact info."
      back={{ href: '/settings', label: 'Settings' }}
      actions={
        profile.handle ? (
          <Link
            href={`/people/${profile.handle}`}
            className="inline-flex items-center gap-1.5 rounded-control border border-border-strong px-3 py-1.5 text-body-sm font-medium text-text transition-colors hover:bg-surface-elevated"
          >
            <ExternalLink className="h-3.5 w-3.5" /> View profile
          </Link>
        ) : undefined
      }
    >
      <ProfileActivationWelcome
        status={onboarding}
        name={profile.display_name ?? undefined}
      />
      <div className="mb-8">
        <LocationTimezoneCard currentTimezone={(profile as { home_timezone: string | null }).home_timezone} />
      </div>
      {/* hideSpotlight (ADR-522): the full Spotlight enable/publish block is NOT shown here. The canonical
          in-app control is the rail's `account.spotlight` module; identity settings and Spotlight stay
          decoupled. Members design their page with the in-rail grid builder on their own profile
          (/people/<handle>) — the classic Puck editor is retired. */}
      <ProfileForm
        userId={user.id}
        hideSpotlight
        initial={{
          displayName: profile.display_name ?? '',
          handle:      profile.handle ?? '',
          bio:         profile.bio ?? '',
          // Fragment-stripped (ADR-829): the form edits the clean URL; the #fp focus fragment
          // is re-mirrored on save from avatarFocal below.
          avatarUrl:   profile.avatar_url ? avatarSrc(profile.avatar_url) : '',
          avatarFocal: readProfileAvatarFocus((profile as { meta?: unknown }).meta),
          headerImageUrl,
          headerImageAssetId: profile.header_image_asset_id ?? null,
          headerFocal: readProfileHeaderFocus((profile as { meta?: unknown }).meta),
          overlayStyle: readProfileOverlayStyle((profile as { meta?: unknown }).meta),
          overlayColor: readProfileOverlayColor((profile as { meta?: unknown }).meta) ?? '',
          email:       user.email ?? '',
          phone:       profile.phone ?? '',
          city:        profile.city ?? '',
          website:     profile.website ?? '',
          spotlightEnabled,
          spotlightPublished,
          canEnableSpotlight,
          profileTheme: (profile as { profile_theme?: string | null }).profile_theme ?? null,
        }}
      />
      <EmailSignatureCard
        initial={(profile as { email_signature: string | null }).email_signature ?? ''}
        autoDefault={defaultSignature(profile.display_name ?? null)}
      />
      {connect && qrSvg && <ProfileQrCard svg={qrSvg} link={qrLink} codeId={connect.id} studioTease={studioTease} />}
    </FocusTemplate>
  )
}
