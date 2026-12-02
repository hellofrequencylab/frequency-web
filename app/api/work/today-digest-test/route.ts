// The morning digest SELF TEST (SCAN-1499, docs/RUNBOOKS.md "Morning digest", gate step 2). A signed-in staff
// member with a two-step session opens this to send THEMSELVES one test copy, switch on or off, logged under
// the test key so their real digest still goes out. CRON_SECRET is a sensitive Vercel variable nobody can read
// back, so the cron's ?only= path cannot be called by hand; this can, and it can only ever reach the caller.
import { NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/admin/guard'
import { runTodayDigests } from '@/lib/work/today-digest'
import { log } from '@/lib/log'

export const dynamic = 'force-dynamic'

export async function GET() {
  const { profileId } = await requireAdmin('admin')
  const result = await runTodayDigests({ limit: 1, only: profileId })
  log.info('work.today_digest.self_test', { ...result })
  return NextResponse.json({ ok: true, test: true, ...result })
}
