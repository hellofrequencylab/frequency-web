/**
 * Where the two halves of a view link live, and the cleanup account erasure needs.
 *
 * A view link has a lookup file outside every owner's folder, named by the digest of the link
 * and sealed, so it cannot be found by account. To let erasure remove it anyway, the owner's own
 * folder keeps one small index entry per live link, `link-<digest>.txt`. The entry's name is the
 * lookup file's name, so listing the folder is enough to know what to remove.
 *
 * This file imports nothing, so lib/account-erasure.ts can load it without pulling in sign-in
 * or the service-role client.
 */
export const LINKS = 'mindmap-studio-links'
export const linkPath = (digest: string) => LINKS + '/' + digest + '.txt'
export const indexName = (digest: string) => 'link-' + digest + '.txt'
export const indexPattern = /^link-([a-f0-9]{64})\.txt$/
const sharePattern = /^share-([1-9]|1\d|2[0-4])\.txt$/
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const PAGE = 1000

/**
 * A map shared with a Space's team has the same two halves. The owner's folder holds one marker,
 * `team-<place>-<space>-<map>.txt`, and the Space has a lookup file that lists it. The marker's name
 * says exactly where the lookup file is, so listing the owner's folder is enough to remove it.
 */
export const TEAMS = 'mindmap-studio-spaces'
const id = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
export const teamPath = (spaceId: string, mapId: string) => TEAMS + '/' + spaceId + '/' + mapId + '.txt'
export const teamName = (slot: number, spaceId: string, mapId: string) => 'team-' + slot + '-' + spaceId + '-' + mapId + '.txt'
export const teamPattern = new RegExp('^team-([1-9]|1\\d|2[0-4])-(' + id + ')-(' + id + ')\\.txt$')

/** The part of a storage bucket this needs. Path A's ErasureAdmin bucket fits as it is. */
type LinkBucket = {
  list: (prefix: string, opts: { limit: number; offset: number }) =>
    PromiseLike<{ data: { name: string }[] | null; error: { message: string } | null }>
  remove: (paths: string[]) => PromiseLike<{ error: { message: string } | null }>
  /** Optional. With it, links made before the index existed are found from the owner's link files. */
  download?: (path: string) => PromiseLike<{ data: Blob | null; error: unknown }>
}

/**
 * Remove the lookup file of every view link and every Space share one account has, in one call. It reads only that
 * account's own folder and never lists the lookup folder. Never throws.
 *
 * Call it BEFORE the account's folder is removed: the folder is the index. Afterwards there is
 * nothing to read and it reports zero. Safe to repeat.
 */
export async function eraseMapLinks(bucket: LinkBucket, authUserId: string): Promise<{ links: number; failures: string[] }> {
  try {
    // An empty or malformed id would list a shared folder, which is every member's maps.
    if (typeof authUserId !== 'string' || !uuid.test(authUserId)) return { links: 0, failures: ['mindmap links: auth user id is not a uuid'] }
    const prefix = 'mindmap-studio/' + authUserId
    const digests = new Set<string>()
    const teams = new Set<string>()
    const failures: string[] = []
    for (let offset = 0; ; offset += PAGE) {
      const { data, error } = await bucket.list(prefix, { limit: PAGE, offset })
      if (error) return { links: 0, failures: ['mindmap links: ' + error.message] }
      const rows = data ?? []
      for (const row of rows) {
        const entry = indexPattern.exec(row.name)
        const team = teamPattern.exec(row.name)
        if (entry) digests.add(entry[1])
        else if (team) teams.add(teamPath(team[2], team[3]))
        else if (bucket.download && sharePattern.test(row.name)) {
          try {
            const file = await bucket.download(prefix + '/' + row.name)
            const digest: unknown = file.data && file.data.size <= 512 ? JSON.parse(await file.data.text()).digest : null
            if (typeof digest === 'string' && /^[a-f0-9]{64}$/.test(digest)) digests.add(digest)
            else failures.push('mindmap links: no usable link in ' + row.name)
          } catch {
            failures.push('mindmap links: could not read ' + row.name)
          }
        }
      }
      if (rows.length < PAGE) break
    }
    if (digests.size || teams.size) {
      const { error } = await bucket.remove([...[...digests].map(linkPath), ...teams])
      if (error) return { links: 0, failures: [...failures, 'mindmap links: ' + error.message] }
    }
    return { links: digests.size + teams.size, failures }
  } catch (err) {
    return { links: 0, failures: ['mindmap links: ' + (err instanceof Error ? err.message : String(err))] }
  }
}
