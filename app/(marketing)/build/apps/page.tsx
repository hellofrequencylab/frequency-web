import type { Metadata } from 'next'
import { buildGate } from '@/app/(brief)/build/_library/gate'
import { BuildShell } from '@/components/frequency/site/shell/library-chrome'
import { PrivatePageTracker } from '@/components/frequency/site/shell/private-page-tracker'
import { AppsLibrary } from '@/components/frequency/site/pages/app-studio/apps-library'
import { appLibraryLinks } from './app-library-links'
import { appNotes } from './app-notes'
import { LINK_ONLY_ROBOTS } from '@/lib/seo/link-only'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: 'Apps · Build',
  robots: LINK_ONLY_ROBOTS,
  referrer: 'no-referrer',
}

export default async function AppsPage() {
  const locked = await buildGate('apps', { bare: true })
  if (locked) return locked
  const links = await appLibraryLinks()
  return (
    <BuildShell bare signedIn>
      <AppsLibrary notes={appNotes} links={links} />
      <PrivatePageTracker page="/build/apps" />
    </BuildShell>
  )
}
