// UNPUBLISHING MEANS STAYING UNPUBLISHED (LIVE-4649). A publish scheduled in the editor puts the website back
// online when its time comes, whatever the switch in Settings says. So turning the website off takes the
// scheduled publish away first, through the same revision check every editor save uses. The draft, the live
// version and the history stay as they are.

/** The two calls this needs from the client the caller already holds. */
export interface ScheduleClient {
  from: (table: string) => { select: (columns: string) => { eq: (column: string, value: string) => { maybeSingle: () => PromiseLike<{ data: { website_editor?: unknown } | null; error: unknown }> } } }
  rpc: (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>
}

/** False when the schedule could not be read or removed; the website must then stay as it is. */
export async function cancelScheduledPublish(db: ScheduleClient, spaceId: string): Promise<boolean> {
  // A second look, because an open editor can save between the read and the write.
  for (let tries = 0; tries < 2; tries++) {
    const { data, error } = await db.from('space_private_state').select('website_editor').eq('space_id', spaceId).maybeSingle()
    if (error) return false
    const state = data?.website_editor as { revision?: unknown; scheduled?: unknown } | null | undefined
    if (!state?.scheduled) return true
    if (typeof state.revision !== 'number') return false
    const saved = await db.rpc('save_website_editor', {
      p_space_id: spaceId, p_expected_revision: state.revision, p_publish: false,
      p_state: { ...state, revision: state.revision + 1, scheduled: null },
    })
    if (saved.error) return false
    if (saved.data === true) return true
  }
  return false
}
