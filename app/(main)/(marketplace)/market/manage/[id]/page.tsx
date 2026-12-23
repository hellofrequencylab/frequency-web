import { notFound, redirect } from 'next/navigation'
import { FocusTemplate } from '@/components/templates'
import { getMyProfileId } from '@/lib/auth'
import { getProduct } from '@/lib/commerce/products'
import { EditProductForm } from './edit-product-form'

// Edit one of my own Market listings (LIVE-4824). Before this a personal seller could publish, hide or
// delete a listing but never fix its price, its photos or a typo without posting it again.

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Edit listing' }

export default async function EditMyProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const profileId = await getMyProfileId()
  if (!profileId) redirect(`/sign-in?next=/market/manage/${id}`)

  const product = await getProduct(id)
  // Only the maker's own listing: a Space's products are edited in that Space's Shop.
  if (!product || product.ownerKind !== 'profile' || product.ownerProfileId !== profileId) notFound()

  return (
    <FocusTemplate title="Edit listing" description="Changes show in the Market as soon as you save." back={{ href: '/market/manage', label: 'My storefront' }}>
      <EditProductForm
        id={product.id}
        title={product.title}
        price={product.priceCents ? String(product.priceCents / 100) : ''}
        category={product.category ?? ''}
        description={product.description ?? ''}
        images={product.images}
      />
    </FocusTemplate>
  )
}
