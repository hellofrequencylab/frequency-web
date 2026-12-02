// Write one owner's card_faces row (LIVE-2727). The owner columns carry PARTIAL unique indexes
// (card_faces_profile_idx / card_faces_space_idx, `WHERE ... IS NOT NULL`), and Postgres cannot infer a
// partial index from a bare ON CONFLICT (col): `upsert(..., { onConflict })` failed every save with 42P10,
// so a member, a Space owner or staff could never change what a card opens. Update the owner's row when
// there is one, insert it otherwise, and say so when the write fails.

type FaceTable = {
  select: (cols: string) => { eq: (col: string, v: string) => { maybeSingle: () => PromiseLike<{ data: unknown; error: { message: string } | null }> } }
  update: (row: Record<string, unknown>) => { eq: (col: string, v: string) => PromiseLike<{ error: { message: string } | null }> }
  insert: (row: Record<string, unknown>) => PromiseLike<{ error: { message: string } | null }>
}

export async function saveFaceRow(
  table: () => FaceTable,
  ownerCol: 'profile_id' | 'space_id',
  ownerId: string,
  row: Record<string, unknown>,
): Promise<boolean> {
  const { data: existing, error: readError } = await table().select('id').eq(ownerCol, ownerId).maybeSingle()
  if (readError) {
    console.error('[member-cards] face read before save failed', readError.message)
    return false
  }
  const id = (existing as { id?: string } | null)?.id
  const { error } = id ? await table().update(row).eq('id', id) : await table().insert({ ...row, [ownerCol]: ownerId })
  if (error) console.error('[member-cards] face save failed', error.message)
  return !error
}
