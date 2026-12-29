import 'server-only'

// Email Studio (2026) Phase 4 — the SEND-TIME data binding for email. Two jobs, both run in the compile path
// (lib/email-studio/send.ts) just before an EmailDoc is rendered, so an email always ships LIVE data:
//
//   1. resolveProductRefs — the data-bound `productCard` block. It carries a product REFERENCE (the picked
//      product's id) plus a SNAPSHOT of the title / price / image / link taken when it was picked. At send
//      time this refreshes that snapshot from the live commerce catalog (lib/commerce/products.getProduct),
//      so the card never goes stale. Fail-safe: a deleted / missing product keeps the last-known snapshot
//      (a graceful fallback), never a blank or a crash.
//
//   2. renderTransactionalTemplate — the seam that makes the hardcoded transactional emails (lib/email.ts)
//      WYSIWYG-editable. When an operator has seeded + edited the matching template row (email_templates,
//      matched by the transactional preset NAME), the sender renders from that editable block tree instead of
//      its hardcoded string; otherwise this returns null and the sender keeps its proven hardcoded copy.
//      Additive + safe: any error returns null, so a transactional send is never broken by this path.
//
// Server-only (reads the RLS-deny-all email_templates via the admin client, behind app-code authz). Voice
// canon: no em dashes in any copy this module emits.
//
// 2026-09-05 (scan2 L4-04, L9-09): job 2 above is gone. renderTransactionalTemplate had no caller (the
// welcome and invite senders in lib/email.ts deliberately never imported this server-only module), and
// the "seeder" that was to write the matching email_templates row never existed, so the editable
// transactional path was dead at both ends. It was removed together with lib/email-studio/presets.ts
// (the transactional presets and EMAIL_PRESETS, imported by nothing outside their own test). Every
// transactional sender renders its hardcoded copy; nothing here reads email_templates any more. Only
// job 1 (resolveProductRefs + productVarsFromLayout, consumed by lib/email-studio/send.ts) remains.
//
// 2026-09-07 (LIVE-164): with no writer and no reader left, the email_templates table itself is dropped
// by supabase/migrations/20270345002200. The paragraphs above describe a table that no longer exists.

import { getProduct, listPublicSpaceCatalog } from '@/lib/commerce/products'
import { formatPriceCents } from '@/lib/commerce/types'
import { journeySlugsByPlanId } from '@/lib/journeys/paid'
import { journeyPublicPath } from '@/lib/journeys/sales-path'
import type { EntityLayout } from '@/lib/entity-blocks/layout'
import type { EmailRenderLayout } from './render-layout'
import { legacySpaceLayoutWriteError } from '@/lib/entity-blocks/legacy-write-guard'
import { upgradeLayout } from '@/lib/entity-blocks/node-tree'

// ── 1. Product card resolution ─────────────────────────────────────────────────────────────────────────────

// Canonical site URL, inlined from the env rather than imported from @/lib/site — that module
// pulls the nav registry (lib/nav/registry -> nav-areas) into this send-path module's graph, which
// needlessly drags the whole navigation tree into every email compile. Same value, no heavy edge.
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '') ?? 'https://frequencylocal.com'

/** The public app link for a commerce product. A Journey uses its sales page, not `/market/<id>`. */
function productUrl(id: string, journeySlug?: string | null): string {
  if (journeySlug) return `${SITE_URL}${journeyPublicPath(journeySlug)}`
  return `${SITE_URL}/market/${id}`
}

/** EMAIL-238: a Space's live products as pick-ready Product card snapshots (the email writer's "Which product"),
 *  newest first. The send still refreshes the picked one from the live catalog; this is only the first look. */
export async function listSpaceProductSnapshots(spaceId: string, limit = 12): Promise<Array<{ id: string; title: string; price: string; image: string; url: string }>> {
  try {
    const products = (await listPublicSpaceCatalog(spaceId)).slice(0, limit)
    const planIds = products.filter((p) => p.productKind === 'journey' && p.journeyPlanId).map((p) => p.journeyPlanId as string)
    const slugs = planIds.length ? await journeySlugsByPlanId(planIds) : new Map<string, string>()
    return products.map((p) => ({
      id: p.id,
      title: p.title,
      price: typeof p.priceCents === 'number' && Number.isFinite(p.priceCents) ? formatPriceCents(p.priceCents) : '',
      image: p.images[0] ?? '',
      url: productUrl(p.id, p.journeyPlanId ? slugs.get(p.journeyPlanId) ?? null : null),
    }))
  } catch {
    return []
  }
}

/**
 * Refresh the email's `productCard` block from the LIVE catalog. A block id appears at most once per layout,
 * so there is at most one product card; when it carries a `product` ref, this fetches the current product and
 * overwrites the block's title / price / image / url with fresh values. A missing / deleted product leaves the
 * stored snapshot untouched (graceful fallback). Pure aside from the single read; returns a NEW layout (never
 * mutates the input) and is fail-safe: any error yields the input unchanged.
 */
export async function resolveProductRefs<T extends EmailRenderLayout>(layout: T): Promise<T> {
  if (legacySpaceLayoutWriteError(layout, null)) {
    const native = upgradeLayout(layout)
    if (!native) return layout
    const rows = await Promise.all(native.rows.map(async row => ({ ...row, cells: await Promise.all(row.cells.map(async cell => Promise.all(cell.map(async node => {
      if (node.type !== 'productCard' || node.hidden || !node.content) return node
      const resolved = await resolveProductRefs({ content: { productCard: node.content } })
      return { ...node, content: resolved.content?.productCard ?? node.content }
    })))) })))
    return { ...native, rows } as unknown as T
  }
  const src = (layout as EntityLayout).content
  if (!src || typeof src !== 'object') return layout
  const bag = (src as Record<string, Record<string, unknown>>).productCard
  if (!bag || typeof bag !== 'object') return layout
  const ref = bag.product as { id?: unknown } | undefined
  const id = typeof ref?.id === 'string' ? ref.id.trim() : ''
  if (!id) return layout

  let product = null
  try {
    product = await getProduct(id)
  } catch {
    product = null
  }
  if (!product) return layout // graceful: keep the last-known snapshot

  let journeySlug: string | null = null
  if (product.productKind === 'journey' && product.journeyPlanId) {
    const slugs = await journeySlugsByPlanId([product.journeyPlanId])
    journeySlug = slugs.get(product.journeyPlanId) ?? null
  }

  const price =
    typeof product.priceCents === 'number' && Number.isFinite(product.priceCents)
      ? formatPriceCents(product.priceCents)
      : typeof bag.price === 'string'
        ? bag.price
        : ''
  // The key `productCard` is a fixed literal, never a user value, so the computed write is injection-safe.
  const resolved: Record<string, unknown> = {
    ...bag,
    title: product.title || (typeof bag.title === 'string' ? bag.title : ''),
    price,
    image: product.images[0] ?? (typeof bag.image === 'string' ? bag.image : ''),
    url: productUrl(product.id, journeySlug),
  }
  return { ...layout, content: { ...(src as Record<string, Record<string, unknown>>), productCard: resolved } } as T
}

/**
 * The product merge variables (`product.title` / `product.price` / `product.url`) read off the (already
 * resolved) email layout's product card. Pure — call AFTER resolveProductRefs so the tokens carry the live
 * values. Absent tokens fall back to MERGE_TAG_DEFAULT_FALLBACKS at applyMergeTags time.
 */
export function productVarsFromLayout(layout: EmailRenderLayout): Record<string, string> {
  if (legacySpaceLayoutWriteError(layout, null)) {
    const native = upgradeLayout(layout)
    const first = native?.rows.flatMap(row => row.cells.flat()).find(node => node.type === 'productCard' && !node.hidden)
    return first?.content ? productVarsFromLayout({ content: { productCard: first.content } }) : {}
  }
  const bag = ((layout as EntityLayout).content as Record<string, Record<string, unknown>> | undefined)?.productCard
  if (!bag) return {}
  const vars: Record<string, string> = {}
  if (typeof bag.title === 'string' && bag.title.trim()) vars['product.title'] = bag.title
  if (typeof bag.price === 'string' && bag.price.trim()) vars['product.price'] = bag.price
  if (typeof bag.url === 'string' && bag.url.trim()) vars['product.url'] = bag.url
  return vars
}
