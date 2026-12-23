import { notFound, redirect } from 'next/navigation'
import { MapPin } from 'lucide-react'
import { createAdminClient } from '@/lib/supabase/admin'
import { FocusTemplate } from '@/components/templates'
import { ClaimButton } from './claim-button'
import { spaceCheckinHref } from '@/lib/spaces/checkin-landing'

export const dynamic = 'force-dynamic'

// Scan destination, not a browse page: title carries the node's label for the
// tab/share sheet; noindex because the URL exists to be scanned, not searched
// (and may carry a signed secret in the query).
export async function generateMetadata({ params }: { params: Promise<{ nodeId: string }> }) {
  const { nodeId } = await params
  const { data: node } = await createAdminClient()
    .from('nodes')
    .select('label, active')
    .eq('id', nodeId)
    .maybeSingle()
  return {
    title: node?.active && node.label ? node.label : 'Node',
    robots: { index: false },
  }
}

// Landing page for a scanned physical node (the URL a QR/NFC encodes:
// /n/<nodeId>). Shows the spot + a Claim button that runs the verified pipeline.
export default async function NodePage({
  params,
  searchParams,
}: {
  params: Promise<{ nodeId: string }>
  searchParams: Promise<{ s?: string; m?: string }>
}) {
  const { nodeId } = await params
  const { s: secret, m: medium } = await searchParams
  const admin = createAdminClient()

  const { data: node } = await admin
    .from('nodes')
    .select('id, label, type, kind, space_id, zaps_value, active, partner_id')
    .eq('id', nodeId)
    .maybeSingle()
  if (!node || !node.active) notFound()

  // A Space's door check-in (its placard or printed code) lands on the Space's OWN page, with the
  // check-in featured at the top (components/spaces/featured-checkin.tsx). The signed `s` and the
  // medium ride along, so the claim there runs the same verified pipeline as the button below. A
  // private Space keeps this page: a visitor who is not a member would get a 404 there.
  if (node.kind === 'checkin' && node.space_id) {
    const { data: space } = (await admin
      .from('spaces')
      .select('slug, visibility')
      .eq('id', node.space_id)
      .maybeSingle()) as { data: { slug: string | null; visibility?: string | null } | null }
    if (space?.slug && space.visibility !== 'private') {
      redirect(spaceCheckinHref(space.slug, node.id, secret ?? null, medium ?? null))
    }
  }

  let partnerName: string | null = null
  if (node.partner_id) {
    const { data: partner } = await admin
      .from('partners')
      .select('name')
      .eq('id', node.partner_id)
      .maybeSingle()
    partnerName = partner?.name ?? null
  }

  return (
    <FocusTemplate
      width="narrow"
      divider={false}
      title={node.label ?? 'Check in'}
      description={partnerName ? `at ${partnerName}` : undefined}
    >
      <div className="text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-card bg-primary-bg text-primary-strong">
          <MapPin className="h-8 w-8" />
        </div>

        <p className="mt-4 text-body-sm text-muted">
          {node.zaps_value > 0
            ? `Claim this spot to earn ${node.zaps_value} Zaps.`
            : 'Claim this spot.'}{' '}
          Claiming saves that you were here{node.kind === 'checkin' ? ', and the Space can see it' : ''}. Nothing is saved until you press the button.
        </p>

        <div className="mt-6 flex justify-center">
          <ClaimButton nodeId={node.id} secret={secret ?? null} medium={medium ?? null} />
        </div>
      </div>
    </FocusTemplate>
  )
}
