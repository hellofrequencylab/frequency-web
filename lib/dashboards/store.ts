import 'server-only'
import { cache } from 'react'
import { createAdminClient } from '@/lib/supabase/admin'
import { CONSOLE_DASHBOARDS_KEY, parseDashboardSet, type DashboardSet } from './config'

// The role dashboard store (LIVE-3730): one platform_settings row holds every dashboard and who sees which.
// Read behind the console Today gate and /admin/dashboards (requireAdmin); written only by that page's actions.

/** The stored dashboards, parsed whole. A read error or no row gives the three built-in dashboards. */
export const readDashboardSet = cache(async (): Promise<DashboardSet> => {
  try {
    const { data } = await createAdminClient().from('platform_settings').select('value').eq('key', CONSOLE_DASHBOARDS_KEY).maybeSingle()
    return parseDashboardSet(data?.value ?? null)
  } catch {
    return parseDashboardSet(null)
  }
})

/** Save the whole set. It is parsed first, so nothing unknown is ever stored. */
export async function writeDashboardSet(set: DashboardSet, by: string): Promise<void> {
  const clean = parseDashboardSet(set)
  const { error } = await createAdminClient()
    .from('platform_settings')
    .upsert({ key: CONSOLE_DASHBOARDS_KEY, value: JSON.stringify(clean), updated_at: new Date().toISOString(), updated_by: by })
  if (error) throw new Error('Dashboards could not be saved')
}
