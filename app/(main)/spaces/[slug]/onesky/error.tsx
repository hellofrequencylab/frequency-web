'use client'

import { useParams } from 'next/navigation'
import { OneskyError } from '@/components/onesky/onesky-status'

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const slug = useParams<{ slug?: string }>()?.slug
  const back = typeof slug === 'string' && slug ? { href: '/apps?space=' + encodeURIComponent(slug), label: 'Space apps' } : { href: '/apps', label: 'My apps' }
  return <OneskyError error={error} reset={reset} back={back} />
}
