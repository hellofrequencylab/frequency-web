import Link from 'next/link'
import { sampleQrBudget } from '@/lib/apps/sample-plan-store'
import { Suspense } from 'react'
import { ScanLine, Users, Nfc } from 'lucide-react'
import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { resolveSpaceManageAccess, getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { spaceFunctionAccess } from '@/lib/spaces/functions'
import { codeCapForPlan, listSpaceCodes, listSpaceScanRows, spaceCodeCap } from '@/lib/qr/space-codes'
import { summarizeScans } from '@/lib/qr/analytics'
import { QrSplashForm } from '@/components/spaces/qr-splash-form'
import { StaffPreviewBanner } from '@/components/spaces/staff-preview-banner'
import { FeatureLockedNotice } from '@/components/spaces/feature-locked-notice'
import { MeterUpsell } from '@/components/pricing/meter-upsell'
import { SectionHeader } from '@/components/ui/section-header'
import { StatCard } from '@/components/ui/stat-card'
import { SpaceStockQr } from '@/modules/qr'
import { stockSpaceUrl } from '@/lib/qr/stock-space'
import { SITE_URL } from '@/lib/site'

// QR BODY — the chrome-free QR studio, lifted out of the standalone /settings/qr page (Stage D2) so it
// renders in TWO places from one source: (1) that page, wrapped in its FocusTemplate chrome, and (2)
// INLINE in the Space profile body as the QR codes `?panel=` workspace (components/spaces/workspace/
// space-body-panel.tsx). It owns NO page chrome (the caller frames it) and SELF-GATES server-side so it is
// safe to mount anywhere: it returns null when the viewer may not manage this Space (the standalone page
// still 404s via its own gate, so a null here never renders a bare 200). When the QR function is locked for
// a non-staff viewer it returns the FeatureLockedNotice (the caller keeps the plain framing); otherwise the
// QR + splash editor plus per-space scan analytics.
//
// STAFF PREVIEW (a janitor viewing a Space they don't manage): a Staff preview banner shows and the form
// renders READ-ONLY. Every WRITE action stays gated on canEditProfile server-side. TENANCY: every read is
// scoped to space.id. VOICE (CONTENT-VOICE §10): plain labels, no narrated feelings, no em/en dashes.

export async function QrBody({ slug }: { slug: string }) {
  const caller = await getCallerProfile()
  const viewerProfileId = caller?.id ?? null

  // Resolve the Space, failing closed on a missing / not-visible Space (no existence leak).
  const space = await getVisibleSpaceBySlug(slug, viewerProfileId)
  if (!space) return null

  // SELF-GATE on canManage (owner / admin / editor) OR staffViewing (a janitor previewing). Render
  // nothing for everyone else — the standalone page adds its own notFound() so it still 404s.
  const { canManage, staffViewing } = await resolveSpaceManageAccess(
    space,
    viewerProfileId,
    caller?.webRole,
  )
  if (!canManage && !staffViewing) return null

  const brandName = space.brandName ?? space.name
  // The projected plan label is only for the tier-based notices (ADR-246).
  const spacePlan = (space as { plan?: string | null }).plan ?? null

  // PER-SPACE FUNCTION GATE (per-space-roles Phase 2). QR codes default to editor (the old
  // canEditProfile threshold); a staff janitor keeps the read-only preview (every write stays gated).
  const caps = await getSpaceCapabilities(space, viewerProfileId)
  if (!staffViewing && !spaceFunctionAccess(space, 'qr', caps.role)) {
    return (
      <FeatureLockedNotice
        brandName={brandName}
        slug={space.slug}
        type={space.type}
        label="QR codes"
        reason={spaceFunctionAccess(space, 'qr', 'admin') ? 'role' : 'disabled'}
        canManageMembers={caps.canManageMembers}
        // Phase 4: the QR meter key, so a PLAN-reason notice carries the allowance ladder instead of
        // rendering no upsell at all. Today this notice only ever fires for 'role' / 'disabled', so
        // the key is inert here; the live prompt is the MeterUpsell on the working surface below.
        featureKey="space_qr"
        currentPlan={spacePlan}
      />
    )
  }

  const preview = sampleQrBudget(space.id, viewerProfileId)
  const [codes, codeCap] = await Promise.all([
    listSpaceCodes(space.id),
    preview?.available ?? spaceCodeCap(space),
  ])
  const tierApplies = codeCap !== null && codeCap === codeCapForPlan(spacePlan)

  return (
    <>
      {staffViewing && <StaffPreviewBanner spaceName={brandName} />}

      <div className="space-y-10">
        <section>
          <SectionHeader title="Your Space QR code" />
          <SpaceStockQr url={stockSpaceUrl(SITE_URL, space.slug)} slug={space.slug} name={brandName} />
        </section>
        <section id="scans" className="scroll-mt-20">
          <SectionHeader title="Scans" />
          <Suspense fallback={<StatsSkeleton />}>
            <SpaceScanStats spaceId={space.id} />
          </Suspense>
        </section>

        <section>
          <SectionHeader title="Codes" count={codes.length} />
          {/* Only advertise the tier ladder when it describes this Space's actual limit. */}
          {preview && (
            <p className="mb-4 text-body-sm">
              Sample Studio · {codes.length} saved{preview.reserved ? ' + ' + preview.reserved + ' simulated' : ''} of {preview.included} codes.{' '}
              <Link className="underline" prefetch={false} href="/apps#plans">Adjust test plan</Link>
            </p>
          )}
          {!preview && codeCap !== null && !tierApplies && (
            <p className="mb-4 text-body-sm">
              {codes.length} of {codeCap} editable {codeCap === 1 ? 'code' : 'codes'} used.
            </p>
          )}
          {!preview && tierApplies && (
            <MeterUpsell
              featureKey="space_qr"
              currentTier={spacePlan}
              usage={codes.length}
              upgradeHref={`/spaces/${space.slug}/settings/billing`}
              className="mb-4"
            />
          )}
          <QrSplashForm
            viewerId={viewerProfileId ?? undefined}
            spaceId={space.id}
            slug={space.slug}
            codes={codes}
            codeCap={codeCap}
            readOnly={staffViewing}
          />
        </section>
      </div>
    </>
  )
}

// Per-space scan stats (this Space's codes only). A self-contained async section so the page shell
// paints before the scan rollup resolves (PAGE-FRAMEWORK §5).
async function SpaceScanStats({ spaceId }: { spaceId: string }) {
  const scans = await listSpaceScanRows(spaceId)
  if (!scans) return <p role="status" className="text-body-sm text-muted">Scan totals are unavailable. Refresh to try again.</p>
  const summary = summarizeScans(scans)
  return (
    <div className="grid grid-cols-2 gap-3 @lg:grid-cols-3">
      <StatCard bordered label="Total scans" value={summary.total.toLocaleString()} icon={ScanLine} />
      <StatCard
        bordered
        label="Signed-in scanners"
        value={summary.unique.toLocaleString()}
        icon={Users}
      />
      <StatCard
        bordered
        label="Tapped tags"
        value={summary.byMedium.nfc.toLocaleString()}
        icon={Nfc}
        detail={`${summary.byMedium.qr.toLocaleString()} printed`}
      />
    </div>
  )
}

// Dimension-matched skeleton for the streamed stats (no CLS, PAGE-FRAMEWORK §5.4).
function StatsSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-3 @lg:grid-cols-3">
      {Array.from({ length: 3 }).map((_, i) => (
        <div
          key={i}
          className="h-20 animate-pulse rounded-card border border-border bg-surface-elevated/50"
        />
      ))}
    </div>
  )
}
