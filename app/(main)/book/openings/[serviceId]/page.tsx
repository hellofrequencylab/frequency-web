import { redirect, notFound } from 'next/navigation'
import { getMyProfileId } from '@/lib/auth'
import { vacancyTarget } from '@/lib/spaces/booking-vacancies'

// A bell may outlive access to the Space. Resolve it for the current visitor.
export default async function Opening({ params }: { params: Promise<{ serviceId: string }> }) {
  const { serviceId } = await params
  const caller = await getMyProfileId()
  if (!caller) redirect('/sign-in?next=' + encodeURIComponent('/book/openings/' + encodeURIComponent(serviceId)))
  const target = await vacancyTarget(serviceId, caller)
  if (!target) notFound()
  redirect('/spaces/' + encodeURIComponent(target.slug) + '/book?service=' + encodeURIComponent(serviceId))
}
