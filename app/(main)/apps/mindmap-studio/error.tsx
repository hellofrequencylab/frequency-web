'use client'

import { RouteError } from '@/components/ui/route-error'

export default function MindmapError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <RouteError error={error} reset={reset} title="Mindmap Studio hit a snag"
    description="Your saved maps have not changed. Try again, or go back to your apps."
    homeHref="/apps" homeLabel="My apps" />
}
