import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { resolveSpaceManageAccess } from '@/lib/spaces/entitlements'
import { getSpaceContentData } from '@/lib/spaces/content-data'
import { defaultPrimaryCtaLabel } from '@/lib/spaces/profile-config'
import { toProfileContext } from '@/lib/spaces/profile-modules'
import { readSpaceSpotlight, spaceSpotlightGrid, spaceSpotlightNodes } from '@/lib/spaces/spotlight'
import { renderPathEnabled } from '@/lib/platform-flags'
import { resolveNodeRows } from '@/lib/entity-blocks/node-ops'
import { resolveRows } from '@/lib/entity-blocks/layout'
import { fillDataNodes } from '@/lib/entity-blocks/node-seed'
import { withEffectiveDataContent } from '@/lib/spaces/effective-block-content'
import type { BuilderRailData } from '@/components/entity-blocks/profile-page-builder'
import { ConsoleFocusTemplate } from '@/components/templates/console-templates'
import { StaffPreviewBanner } from '@/components/spaces/staff-preview-banner'
import { spotlightLookOf, spotlightWearsTheme } from '@/components/spotlight/themed-space-spotlight'
import { HOUSE_KIT_OPT_IN, spaceLooksFor } from '@/lib/spotlight/layouts'
import { readSiteStyle } from '@/lib/theme/site-style'
import { SpaceSpotlightEditor } from '@/components/spotlight/space-spotlight-editor'
import { SpotlightLibraryLink } from '@/components/spotlight/library-link'
import { getSpaceLayoutRailData } from '../rail-getters'
import { spaceCanTakePayments } from '@/lib/pricing/payments-gate'
import { loadUpgradeOffer } from '@/lib/pricing/business-offer'
import type { UpgradeMomentSetup } from '@/components/pricing/upgrade-moment'
import { siteSubdomainHost } from '@/lib/sites/host'
import { boundSiteDomain } from '@/lib/sites/site-domain'
import { DEFAULT_WWW_CNAME } from '@/lib/sites/vercel-domains'
import { readSpotlightClicks } from '@/lib/spaces/spotlight-clicks'
import { spotlightLinkLabels } from '@/lib/spaces/spotlight-link-target'
import { blockDataList } from '@/lib/entity-blocks/block-data-sources'
import { consoleBack } from '@/lib/spaces/console-back'
import { ensureShareLink } from '@/lib/share/short-link-store'
import { SITE_URL } from '@/lib/site'

// THE SPACE SPOTLIGHT EDITOR PAGE (LIVE-851), in the Space console. Gated like every console page: the
// Space must be visible and the caller a manager (a staff previewer sees it read-only, and every write
// re-gates in its action). Seeds the shared builder with the Spotlight's own one-column layout
// (preferences.spotlight, lib/spaces/spotlight.ts) plus the Space page builder's locked blocks and picker
// data. The preview is the real Spotlight page in a frame (app/spaces/[slug]/spotlight/preview, LIVE-2452).

export const metadata: Metadata = {
  title: 'Spotlight',
  description: 'Build the link page you share: your bookings, offers, Journeys, events and links on one page.',
  robots: { index: false, follow: false },
}

export default async function SpaceSpotlightEditorPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const caller = await getCallerProfile()
  const space = await getVisibleSpaceBySlug(slug, caller?.id ?? null)
  if (!space) notFound()

  const { canManage, staffViewing } = await resolveSpaceManageAccess(space, caller?.id ?? null, caller?.webRole)
  if (!canManage && !staffViewing) notFound()

  const spotlight = readSpaceSpotlight(space.preferences)
  // render_path_spotlight (ADR-1855): switched on, the editor and its preview run on nodes. Off, or on any
  // read error (fail-closed), the type-keyed path below is untouched.
  const nodePath = await renderPathEnabled('spotlight')
  const nodes = nodePath ? spaceSpotlightNodes(spotlight) : null
  // Data blocks draw their own authored header and body from a bag keyed by block type: the first placed
  // node of each type supplies it. A Map, then fromEntries: a node type is never an assigned property name.
  const nodeBags = new Map<string, Record<string, unknown>>()
  for (const row of nodes ? resolveNodeRows(nodes, 'space') : [])
    for (const n of row.cells.flat()) if (n.content && !nodeBags.has(n.type)) nodeBags.set(n.type, n.content)
  const grid = nodes ? { rows: [], content: Object.fromEntries(nodeBags) } : spaceSpotlightGrid(spotlight)
  const rows = nodes ? [] : resolveRows(grid, 'space')
  const context = toProfileContext(space)

  const [data, pageRail, canSell, domain, counts, cards, shortUrl] = await Promise.all([
    getSpaceContentData(context.id, {
      name: context.brandName,
      type: context.type,
      logoUrl: context.logoUrl,
      coverUrl: context.coverUrl,
      tagline: context.tagline,
      primaryCta: { label: defaultPrimaryCtaLabel(context.type), href: `/spaces/${context.slug}/book` },
      slug: context.slug,
      profile: context.profile,
    }),
    // The Space page builder's own seed (null for a non-manager): only its locked blocks and picker data are
    // used here, so a Spotlight offers exactly the function-backed blocks the Space page does.
    canManage ? getSpaceLayoutRailData(slug) : Promise.resolve(null),
    spaceCanTakePayments(space.id, { plan: space.plan ?? null }),
    boundSiteDomain(space),
    canManage ? readSpotlightClicks(space.id) : Promise.resolve(new Map<string, number>()),
    canManage ? blockDataList('linkCards', space.id) : Promise.resolve([]),
    // The Spotlight's short link (frequ.co/s/<code> in production): the one address the editor shows and
    // copies. Made once, the same link every time after; null keeps the long address.
    canManage ? ensureShareLink(SITE_URL, `/spaces/${space.slug}/spotlight`, null) : Promise.resolve(null),
  ])

  // Link card presses over the last 30 days (LIVE-856), by the card's current label, most pressed first. The
  // owner's own links (LIVE-2327) count too, by the label each has in the saved Links block(s); a link since
  // removed drops out, as a removed card does.
  const linkBags = nodes
    ? resolveNodeRows(nodes, 'space').flatMap((row) => row.cells.flat()).filter((n) => n.type === 'links').map((n) => n.content)
    : [grid.content?.links]
  const labels = new Map<string, string>([...cards.map((c): [string, string] => [c.id, c.label]), ...spotlightLinkLabels(linkBags)])
  const clicks = [...counts]
    .filter(([target]) => labels.has(target))
    .sort((a, b) => b[1] - a[1])
    .map(([target, count]) => ({ label: labels.get(target)!, count }))

  // The Spotlight's own addresses (LIVE-855): the paid subdomain link, and spotlight.<domain> on a served domain.
  const subdomain = canSell ? siteSubdomainHost(space.slug) : null
  const ownLinks = { paid: subdomain ? `https://${subdomain}/spotlight` : null, domain, cname: DEFAULT_WWW_CNAME }

  // Selling Link cards need a plan that takes payments (LIVE-854); a free Space sees the upgrade here.
  const upgrade: UpgradeMomentSetup | undefined = canSell
    ? undefined
    : {
        target: { spaceSlug: space.slug, canUpgrade: !!caller?.id && space.ownerProfileId === caller.id },
        offer: await loadUpgradeOffer(),
      }

  // The editor opens showing the Space's real words, the same ones the Spotlight and the Space page draw
  // (effective-block-content.ts): About's eyebrow, title and text were empty placeholders before. Seed-only,
  // nothing is saved until the owner edits, and an authored value always wins.
  const seedContent = withEffectiveDataContent(grid.content, data)
  const seedNodes = nodes ? fillDataNodes(nodes, seedContent) : null

  const seed: BuilderRailData | null = pageRail
    ? {
        matchId: space.slug,
        rows,
        hidden: [],
        content: seedContent,
        style: grid.style ?? {},
        customized: spotlight.layout != null,
        ...(seedNodes ? { nodeLayout: seedNodes } : {}),
        lockedIds: pageRail.lockedIds,
        pickerData: pageRail.pickerData,
      }
    : null

  const themed = spotlightWearsTheme(space)

  const brandName = space.brandName?.trim() || space.name
  return (
    <ConsoleFocusTemplate
      back={consoleBack(slug, 'dashboard')}
      actions={<SpotlightLibraryLink slug={space.slug} />}
      eyebrow="Manage space"
      title="Spotlight"
      description="One link for your bio or business card. Pick what it shows; bookings, sales and messages still land in your console."
      width="wide"
      consoleMeasure="full"
    >
      {staffViewing && !canManage && (
        <div className="mb-6">
          <StaffPreviewBanner spaceName={brandName} />
        </div>
      )}
      <SpaceSpotlightEditor
        slug={space.slug}
        seed={seed}
        initialPublished={spotlight.published}
        readOnly={!canManage}
        upgrade={upgrade}
        ownLinks={ownLinks}
        shortUrl={shortUrl}
        clicks={canManage ? clicks : undefined}
        looks={spotlightLookPicker(space, themed)}
      />
    </ConsoleFocusTemplate>
  )
}

/** The Look picker. Bold, Wildheart and Nocturne lead with Blocks (the page as the owner arranged it), so wearing a house
 *  layout is the owner's own pick and a Space already on one of them is never moved (LIVE-2357). */
function spotlightLookPicker(space: Parameters<typeof spotlightWearsTheme>[0], themed: boolean) {
  const theme = readSiteStyle(space.preferences).theme
  const options = spaceLooksFor(theme)
  if (HOUSE_KIT_OPT_IN.has(theme) && options.length > 0) {
    return { options: [{ look: 'blocks', label: 'Blocks', blurb: 'Your blocks, as you arranged them' }, ...options], current: themed ? spotlightLookOf(space) : 'blocks' }
  }
  return themed ? { options, current: spotlightLookOf(space) } : undefined
}
