import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { buildGate } from '@/app/(brief)/build/_library/gate'
import { BuildShell } from '@/components/frequency/site/shell/library-chrome'
import { AppOverview } from '@/components/frequency/site/pages/app-studio/app-overview'
import { findOverview } from '@/components/frequency/site/pages/app-studio/app-overviews'
import { LINK_ONLY_ROBOTS } from '@/lib/seo/link-only'
import { appLibraryLinks } from '../app-library-links'
import { appNotes } from '../app-notes'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: 'Explore apps · Build',
  robots: LINK_ONLY_ROBOTS,
  referrer: 'no-referrer',
}

export default async function AppInfoPage({ params }: {
  params: Promise<{ slug: string }>
}) {
  const locked = await buildGate('apps', { bare: true })
  if (locked) return locked
  const id = findOverview((await params).slug)
  if (!id) notFound()
  const links = await appLibraryLinks()
  return (
    <BuildShell bare signedIn>
      <AppOverview id={id} key={id} links={links} related={appNotes[id].related} />
    </BuildShell>
  )
}
