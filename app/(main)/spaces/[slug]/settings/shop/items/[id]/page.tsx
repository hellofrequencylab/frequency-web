import { notFound } from 'next/navigation'
import { ConsoleFocusTemplate } from '@/components/templates/console-templates'
import { getProduct } from '@/lib/commerce/products'
import { listVariantsForProducts } from '@/lib/commerce/variants'
import type { ServiceConfig } from '@/lib/commerce/types'
import { ItemForm } from '../../item-form'
import { resolveItemConsole } from '../item-console'
import { ItemMoreMenu } from './item-more-menu'
import { envFlag } from '@/lib/env/string'
import { SITE_URL } from '@/lib/site'
import { TellPeopleSheet } from '@/components/spaces/tell-people-sheet'

// EDIT AN ITEM (LIVE-3293, Daniel 12-09 "its own full page"): one catalog item on its own page, two
// columns with a sticky save bar. The item must belong to this Space (owner_space_id), or the page 404s
// the same as a missing one. A Journey listing is edited in its Journey (LIVE-391), so it 404s here too.

export const metadata = { title: 'Edit item' }

export default async function EditShopItemPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; id: string }>
  searchParams: Promise<{ added?: string }>
}) {
  const { slug, id } = await params
  const { added } = await searchParams
  const { space, consoleHref, brandName, readOnly, shopTabPublished } = await resolveItemConsole(slug)
  const p = await getProduct(id)
  if (!p || p.ownerKind !== 'space' || p.ownerSpaceId !== space.id || p.productKind === 'journey') notFound()
  const variants = (await listVariantsForProducts([p.id])).get(p.id) ?? []
  const svc = (p.metadata as { service?: ServiceConfig } | null)?.service ?? null
  const isPublic = p.status === 'active' && (p.marketPublished || shopTabPublished)
  // TELL YOUR PEOPLE (EMAIL-145, screen S3c): once a product is live, the team can email the Space's list
  // (consent-filtered, next 8 AM), post on its page and copy the link. Opens on its own right after Add.
  const tellPeople =
    envFlag('SPACE_TELL_PEOPLE_ENABLED') && !readOnly && isPublic && p.productKind !== 'service'
      ? await (await import('@/lib/spaces/tell-people')).loadTellPeopleProduct({
          spaceId: space.id,
          productId: p.id,
          title: p.title,
          priceCents: p.priceCents,
          url: `${SITE_URL}/market/${p.id}`,
        })
      : null

  return (
    <ConsoleFocusTemplate
      consoleMeasure="full"
      back={{ href: consoleHref, label: 'Shop' }}
      eyebrow={brandName}
      title={p.title}
      actions={readOnly ? undefined : <ItemMoreMenu slug={slug} id={p.id} viewHref={isPublic ? `/market/${p.id}` : null} />}
    >
      {added ? (
        <p role="status" className="rounded-card border border-success/30 bg-success-bg px-3 py-2 text-body-sm text-success">
          Added. Keep editing here, or head back to the Shop.
        </p>
      ) : null}
      {tellPeople ? (
        <div>
          <TellPeopleSheet plan={tellPeople} autoOpen={!!added} />
        </div>
      ) : null}
      {readOnly ? (
        <p className="rounded-card border border-border bg-surface-elevated/50 px-3 py-2 text-meta text-subtle">
          You are viewing this space as staff. Changes are turned off.
        </p>
      ) : (
        <ItemForm
          slug={slug}
          spaceId={space.id}
          mode="edit"
          status={p.status}
          shopTabPublished={shopTabPublished}
          product={{
            id: p.id,
            title: p.title,
            description: p.description,
            priceCents: p.priceCents,
            productKind: p.productKind,
            condition: p.condition,
            stock: p.stock,
            service: svc && typeof svc === 'object' ? svc : null,
            images: p.images,
            category: p.category,
            tags: p.tags,
            marketPublished: p.marketPublished,
            variants,
            metadata: p.metadata,
          }}
        />
      )}
    </ConsoleFocusTemplate>
  )
}
