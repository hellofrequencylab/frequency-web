import { buildGate } from '@/app/(brief)/build/_library/gate'
import { BuildShell } from '@/components/frequency/site/shell/library-chrome'
import { LINK_ONLY_ROBOTS } from '@/lib/seo/link-only'
import { SpacesAudit } from '@/components/frequency/site/pages/app-studio/spaces-audit'
import rows from './audit-data.json'

export const metadata = { title: 'Spaces audit · Build', robots: LINK_ONLY_ROBOTS, referrer: 'no-referrer' as const }
export const dynamic = 'force-dynamic'

export default async function SpacesAuditPage() {
  const locked = await buildGate('apps', { bare: true })
  if (locked) return locked
  return <BuildShell bare signedIn><SpacesAudit rows={rows} /></BuildShell>
}
