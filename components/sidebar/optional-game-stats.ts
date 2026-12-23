import 'server-only'
import type { DockData } from './game-stats-dock'

// The rail loads several other panels. Resolve its module only when the
// signed-in shell requests stats. Module initialization and the data read
// share one failure boundary. The rail still owns the request-cached read.
export async function optionalGameStats(profileId: string): Promise<DockData | null> {
  try {
    const { loadGameStats } = await import('./right-sidebar')
    return await loadGameStats(profileId)
  } catch {
    return null
  }
}
