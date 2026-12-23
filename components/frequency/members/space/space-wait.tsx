'use client'

import { usePathname } from 'next/navigation'
import { FqSpaceLoading } from './space-loading'

const CONSOLE = /^\/spaces\/[^/]+\/(settings|manage|crm|setup|marketing|loom)(\/|$)/

/** The wait for anything under a Space. Its own back office has no cover, so it gets a rail and a page of rows;
 *  the public page's cover used to flash in front of every settings screen (LIVE-4835). */
export function SpaceWait() {
  if (!CONSOLE.test(usePathname() ?? '')) return <FqSpaceLoading />
  return (
    <div aria-busy="true" aria-label="Loading your Space" className="flex gap-8 p-4 md:p-6">
      <div className="hidden w-56 shrink-0 stack md:block">
        <span className="ev-skel-bar tall" />
        {[0, 1, 2, 3, 4, 5].map((row) => (
          <span key={row} className="ev-skel-bar w60" />
        ))}
      </div>
      <div className="min-w-0 flex-1 stack">
        <span className="ev-skel-bar tall w45" />
        <span className="ev-skel-bar w60" />
        <div className="fqm-sk h-40 w-full rounded-card" />
        <div className="fqm-sk h-40 w-full rounded-card" />
      </div>
    </div>
  )
}
