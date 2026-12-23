import 'server-only'
import { getMyProfileId } from '@/lib/auth'
import { getMindmapHandoffForTask } from '@/lib/crm/tasks'
import { resolveTaskSource } from '@/lib/mindmap-studio/task-handoff'

// WHERE A TO-DO CAME FROM, decided for the current viewer each time and never stored.
//
// A to-do sent from a mind map outlives its source. This is the one reader a Calendar screen asks:
//   linked    the viewer is the sender and the branch is still in one of their saved maps
//   private   the viewer is a teammate: it came from someone's private map, and that is all they learn
//   detached  the map or the branch is gone, or the sender's account was erased. The to-do stays.
// Null means the to-do did not come from a mind map (or the receipt could not be read: say nothing).
// Nothing about the source is shown beyond what resolveTaskSource returns, as its contract requires.

type MindmapTaskSource =
  | { state: 'linked'; label: string; href: string }
  | { state: 'private' }
  | { state: 'detached' }

export async function mindmapTaskSource(taskId: string): Promise<MindmapTaskSource | null> {
  const receipt = await getMindmapHandoffForTask(taskId)
  if (!receipt || receipt === 'failed') return null
  if (receipt.detachedAt || !receipt.sourceRef || !receipt.profileId) return { state: 'detached' }
  const viewer = await getMyProfileId()
  if (!viewer || viewer !== receipt.profileId) return { state: 'private' }
  const source = await resolveTaskSource(viewer, receipt.sourceRef)
  return source.status === 'ok' ? { state: 'linked', label: source.label, href: source.href } : { state: 'detached' }
}
