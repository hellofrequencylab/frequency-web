'use client'

import { OneskyError } from '@/components/onesky/onesky-status'

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <OneskyError error={error} reset={reset} back={{ href: '/apps', label: 'My apps' }} />
}
