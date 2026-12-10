import { Server } from 'lucide-react'
import { DashArea, TileGrid, Tile, MiniStat, MiniGrid } from '@/components/admin/dash'
import { createAdminClient } from '@/lib/supabase/admin'

// Operations layout module (LP7): "Platform" — the platform keys: published pages and the audit trail. Self-fetching RSC; the page owns the janitor + platform-staff
// gate, so this never re-gates. Fail-safe: any read error degrades to honest zeros. The trail is the
// security record of sensitive actions in the last 7 days. Semantic tokens + DashArea grammar only.

const WEEK = 7 * 24 * 60 * 60 * 1000

interface PlatformData {
  pages: number
  auditEntries: number
}

const EMPTY: PlatformData = { pages: 0, auditEntries: 0 }

async function load(): Promise<PlatformData> {
  try {
    const admin = createAdminClient()
    const weekAgo = new Date(new Date().getTime() - WEEK).toISOString()

    const [pages, auditEntries] = await Promise.all([
      admin.from('pages').select('id', { count: 'exact', head: true }),
      admin.from('admin_audit_log').select('id', { count: 'exact', head: true }).gte('created_at', weekAgo),
    ])

    return {
      pages: pages.count ?? 0,
      auditEntries: auditEntries.count ?? 0,
    }
  } catch {
    return EMPTY
  }
}

export async function OperationsPlatform() {
  const { pages, auditEntries } = await load()

  return (
    <DashArea
      icon={Server}
      label="Platform"
      blurb="The platform keys — published pages, payouts and the audit trail. The trail is the security record of sensitive actions in the last 7 days."
      href="/admin/audit"
      hrefLabel="Open audit log"
    >
      <TileGrid>
        <Tile label="Infrastructure">
          <MiniGrid>
            <MiniStat value={pages.toLocaleString()} label="Pages" href="/pages" />
            <MiniStat value={auditEntries.toLocaleString()} label="Audit · 7d" href="/admin/audit" />
          </MiniGrid>
        </Tile>
      </TileGrid>
    </DashArea>
  )
}
