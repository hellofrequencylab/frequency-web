import { notFound } from 'next/navigation'
import { ToolGuide } from '@/components/frequency/site/pages/tools/guide'
import {
  description,
  guides,
  guideId,
  limited,
  offers,
  toolPath,
} from '@/components/frequency/site/pages/tools/offers'
import { PRODUCTS } from '@/lib/apps/products'

type Props = { params: Promise<{ tool: string }> }

export function generateStaticParams() {
  return guides.map((id) => ({ tool: offers[id][0] }))
}

export async function generateMetadata({ params }: Props) {
  const id = guideId((await params).tool)
  if (!id) notFound()
  return {
    title: PRODUCTS[id][0] + ' | ' + offers[id][1],
    description: description(id),
    alternates: { canonical: toolPath(id) },
    ...(limited(id) ? { robots: { index: false, follow: true } } : {}),
  }
}

export default async function Page({ params }: Props) {
  const id = guideId((await params).tool)
  if (!id) notFound()
  return <ToolGuide id={id} />
}
