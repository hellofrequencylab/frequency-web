import { ConsoleFocusTemplate } from '@/components/templates/console-templates'
import { ItemForm } from '../../item-form'
import { resolveItemConsole } from '../item-console'

// ADD AN ITEM (LIVE-3293): the item editor on its own page, empty. A bookable service has its own guided
// way in (the Service Spark at settings/services/new), linked from the Shop console header.

export const metadata = { title: 'Add an item' }

export default async function NewShopItemPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const { space, consoleHref, brandName, readOnly, shopTabPublished } = await resolveItemConsole(slug)
  return (
    <ConsoleFocusTemplate
      consoleMeasure="full"
      back={{ href: consoleHref, label: 'Shop' }}
      eyebrow={brandName}
      title="Add an item"
      description="A product, a gift card, a download or a ticket. Save it Live, or Hidden while you finish it."
    >
      {readOnly ? (
        <p className="rounded-card border border-border bg-surface-elevated/50 px-3 py-2 text-meta text-subtle">
          You are viewing this space as staff. Changes are turned off.
        </p>
      ) : (
        <ItemForm slug={slug} spaceId={space.id} mode="create" shopTabPublished={shopTabPublished} />
      )}
    </ConsoleFocusTemplate>
  )
}
