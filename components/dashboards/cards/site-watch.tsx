import Link from 'next/link'
import { Tile, MiniGrid, MiniStat } from '@/components/admin/dash'
import { readSiteWatch } from '@/lib/site-watch/run'
import type { CardPanel } from './types'

/** Site Watch: open findings by severity, the "Fix today" titles first. */
export const SiteWatchCard: CardPanel = async () => {
  const watch = await readSiteWatch().catch(() => null)
  if (!watch) return <Tile label="Site Watch" span={2} caption="Site Watch could not be read just now. Reload to try again."><Link href="/admin/site-watch" className="text-meta font-semibold text-primary-strong hover:underline">Open Site Watch</Link></Tile>
  const { findings, lastRun } = watch
  const open = findings.filter((f) => f.status === 'open')
  const critical = open.filter((f) => f.severity === 'critical')
  const warn = open.filter((f) => f.severity === 'warn')
  return (
    <Tile label="Site Watch" span={2} caption={lastRun ? undefined : 'Site Watch has not run yet.'}>
      <MiniGrid>
        <MiniStat value={critical.length} label="Fix today" tone={critical.length ? 'bad' : 'good'} href="/admin/site-watch#sw-critical" />
        <MiniStat value={warn.length} label="Worth a look" href="/admin/site-watch#sw-warn" />
      </MiniGrid>
      {critical.length > 0 && (
        <ul className="mt-4 space-y-1 text-body-sm text-text">
          {critical.slice(0, 4).map((f) => <li key={f.fingerprint}>{f.title}</li>)}
        </ul>
      )}
      <Link href="/admin/site-watch" className="mt-3 inline-block text-meta font-semibold text-primary-strong hover:underline">Open Site Watch</Link>
    </Tile>
  )
}
