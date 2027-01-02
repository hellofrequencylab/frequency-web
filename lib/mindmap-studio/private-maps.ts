import 'server-only'
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import { getCachedUser, getMyProfileId } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { listSeatedSpaces } from '@/lib/spaces/operated'
import { getCurrentTeamAccess, teamAccessFor } from '@/lib/spaces/team-access'
import { LIBRARY_FILES_BUCKET } from '@/lib/library/upload-kinds'
import { mapCapacity, MAX_SLOTS, versionsToKeep, type MapCapacity } from './capacity'
import { indexName, indexPattern, linkPath, teamName, teamPath, teamPattern, TEAMS } from './link-index'
import { MAX_MAP_BYTES, readMap, type Mindmap } from './model'

// A place number is valid up to the largest allowance there is. How many places one account may
// fill, and how many revisions it keeps, is asked on every call: see capacity.ts.
const slotSchema = z.number().int().min(1).max(MAX_SLOTS)
const place = '([1-9]|1\\d|2[0-4])'
const revisionName = new RegExp('^' + place + '-([1-9]\\d{0,8})\\.txt$')
const shareName = new RegExp('^share-' + place + '\\.txt$')
// Enough for every place at the largest allowance: 24 maps of 17 files, a link file and an index
// entry each. A folder that reaches this is not one this code made, and fails closed.
const LIST_LIMIT = 500
const revisionSchema = z.number().int().positive().max(999999999)
const headSchema = z.object({ slot: slotSchema, revision: revisionSchema, token: z.string().uuid() })
// mapId stays the same for every revision of one map. Revisions saved before it existed have none.
const recordSchema = z.object({
  token: z.string().uuid(), savedAt: z.string().datetime(), map: z.unknown(), mapId: z.string().uuid().nullish(),
})
const shareSchema = z.object({ mapId: z.string().uuid(), digest: z.string().regex(/^[a-f0-9]{64}$/), createdAt: z.string().datetime() })
// A view link is one opaque token: 32 random bytes. It names no account, place or map. Links made
// in the earlier `account.place.secret` form no longer match and get the ordinary not-found answer.
const linkPattern = /^[A-Za-z0-9_-]{43}$/
// Where a token is looked up (link-index.ts). The file is named by the token's digest and sealed
// with a key made from the token, so the lookup folder alone shows neither a working link nor
// whose map a link opens. The owner's folder keeps an index entry named after each lookup file,
// so account erasure can remove them without searching: eraseMapLinks in link-index.ts.
const pointerSchema = z.object({ owner: z.string().uuid(), slot: slotSchema }).strict()
const part = z.string().regex(/^[A-Za-z0-9_-]{1,400}$/)
const sealedSchema = z.object({ v: z.literal(1), iv: part, tag: part, data: part }).strict()
export type Head = z.infer<typeof headSchema>
export type Entry = Head & { map: Mindmap; savedAt: string; mapId: string | null }
export type Summary = Head & { title: string; savedAt: string; revisions: number[]; shared: boolean; team: (MapSpace & { access: TeamRole }) | null }
/** What a Space's team may do with a shared map. */
export type TeamRole = 'view' | 'edit'
/** A Space by name. An empty name means the member is no longer on that Space's team. */
export type MapSpace = { id: string; name: string }
export type Request =
  | { type: 'list' }
  | { type: 'read'; slot: number; revision: number }
  | { type: 'save'; head: Head | null; map: Mindmap }
  | { type: 'remove'; head: Head }
  | { type: 'share'; head: Head }
  /** Close the current view link and issue a new one in the same step. */
  | { type: 'rotate'; head: Head }
  | { type: 'unshare'; slot: number }
  /** Let one Space's team view or edit this map. Sharing again replaces the Space and the access. */
  | { type: 'team'; head: Head; spaceId: string; access: TeamRole }
  | { type: 'unteam'; slot: number }
export type Reply =
  | { type: 'list'; items: Summary[]; capacity: MapCapacity; spaces: MapSpace[] }
  | { type: 'read'; entry: Entry }
  | { type: 'save'; entry: Entry; trimFailed: boolean }
  | { type: 'remove' }
  /** `link` is shown to the owner once. Only its digest is stored. */
  | { type: 'share'; slot: number; link: string }
  | { type: 'unshare'; slot: number }
  | { type: 'team'; slot: number; space: Summary['team'] }
  /** `conflict` marks a save that was not written because the map changed elsewhere. `latest`
   * is what is stored now, or null when the map was removed. */
  | { type: 'error'; message: string; conflict?: { latest: Entry | null } }

type Team = { spaceId: string; mapId: string; path: string }
type File = { slot: number; revision: number; path: string }
/** The one refusal that means "wrong account", so a screen can tell it from storage trouble. */
export const signInAgain = 'Sign in again with the account that opened this page.'
const unavailable = 'Your saved maps are unavailable. Keep this page open or export a copy and try again.'
const stale = 'This copy has changed elsewhere. Open My maps for the latest version or save your work as a new map.'
const teamUnsure = 'Could not confirm the Space can no longer see this map. Reopen My maps to check.'
/** The most maps one Space's team list holds. */
export const TEAM_LIMIT = 50
const roleSchema = z.enum(['view', 'edit'])
const spaceIdOf = (value: unknown) => z.string().uuid().parse(value).toLowerCase()
const fail = (message: string): Reply => ({ type: 'error', message })
const clash = (latest: Entry | null): Reply => ({ type: 'error', message: stale, conflict: { latest } })
const digestOf = (secret: string) => createHash('sha256').update(secret).digest('hex')
const text = (value: unknown) => new TextEncoder().encode(JSON.stringify(value))
const linkKey = (token: string) => createHash('sha256').update('mindmap-studio/link-key/v1/' + token).digest()
function seal(token: string, pointer: z.infer<typeof pointerSchema>) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', linkKey(token), iv)
  const data = Buffer.concat([cipher.update(JSON.stringify(pointer), 'utf8'), cipher.final()])
  return { v: 1, iv: iv.toString('base64url'), tag: cipher.getAuthTag().toString('base64url'), data: data.toString('base64url') }
}
function unseal(token: string, raw: unknown) {
  const sealed = sealedSchema.parse(raw)
  const open = createDecipheriv('aes-256-gcm', linkKey(token), Buffer.from(sealed.iv, 'base64url'))
  open.setAuthTag(Buffer.from(sealed.tag, 'base64url'))
  const plain = Buffer.concat([open.update(Buffer.from(sealed.data, 'base64url')), open.final()]).toString('utf8')
  return pointerSchema.parse(JSON.parse(plain))
}
const upload = { contentType: 'text/plain', cacheControl: '0', upsert: false }
type Docs = ReturnType<ReturnType<typeof createAdminClient>['storage']['from']>

/** Every name under one owner's folder: saved revisions, at most one view link per map, and the
 * index entry of each link's lookup file. Anything unexpected fails closed. */
async function scan(docs: Docs, prefix: string) {
  const { data, error } = await docs.list(prefix, { limit: LIST_LIMIT })
  if (error || !data || data.length >= LIST_LIMIT) return null
  const files: File[] = []
  const shares = new Map<number, string>()
  const teams = new Map<number, Team[]>()
  for (const row of data) {
    const match = revisionName.exec(row.name)
    const share = shareName.exec(row.name)
    const team = teamPattern.exec(row.name)
    if ((!match && !share && !team && !indexPattern.test(row.name)) || !row.id) return null
    if (match) files.push({ slot: +match[1], revision: +match[2], path: prefix + '/' + row.name })
    else if (share) shares.set(+share[1], prefix + '/' + row.name)
    else if (team) teams.set(+team[1], [...teams.get(+team[1]) ?? [], { spaceId: team[2], mapId: team[3], path: prefix + '/' + row.name }])
  }
  files.sort((a, b) => b.revision - a.revision)
  return { files, shares, teams }
}
async function readShare(docs: Docs, path: string) {
  const file = await docs.download(path)
  if (file.error || !file.data || file.data.size > 512) throw Error('Read failed')
  return shareSchema.parse(JSON.parse(await file.data.text()))
}
/** Tidy what a closed link leaves outside the owner's link file: the lookup file, then its
 * index entry. The entry goes only once the lookup file is confirmed gone, so a lookup file that
 * could not be removed is still named in the owner's folder for account erasure to find. */
async function forget(docs: Docs, prefix: string, digest: string | null) {
  if (!digest) return
  try {
    const lookup = await docs.remove([linkPath(digest)])
    if (!lookup.error) await docs.remove([prefix + '/' + indexName(digest)])
  } catch { /* Left behind, neither file opens anything. */ }
}
/** Turn one view link off. The owner's link file is the authority, so it goes first and its
 * removal is what counts. The lookup file is tidied afterwards: left behind, it opens nothing. */
async function closeLink(docs: Docs, prefix: string, path: string, mustExist = false) {
  const digest = await readShare(docs, path).then(share => share.digest, () => null)
  const removed = await docs.remove([path])
  if (removed.error || (mustExist && removed.data?.length !== 1)) return false
  await forget(docs, prefix, digest)
  return true
}
/** Stop a Space's team seeing a map. Both halves are needed to open it, so either removal is enough
 * to close it. The Space's lookup file goes first: the marker that names it stays until it is gone,
 * so account erasure can always find it. */
async function closeTeams(docs: Docs, teams: Team[] | undefined) {
  if (!teams?.length) return true
  const lookup = await docs.remove(teams.map(t => teamPath(t.spaceId, t.mapId)))
  return !lookup.error && !(await docs.remove(teams.map(t => t.path))).error
}
/** What the owner allows, from the marker in their own folder. Anything but a plain "edit" is view. */
async function teamRole(docs: Docs, team: Team): Promise<TeamRole> {
  try {
    const file = await docs.download(team.path)
    if (file.error || !file.data || file.data.size > 512) return 'view'
    return roleSchema.parse(JSON.parse(await file.data.text()).access)
  } catch {
    return 'view'
  }
}
async function readFile(docs: Docs, file: File): Promise<Entry> {
  const result = await docs.download(file.path)
  if (result.error || !result.data || result.data.size > MAX_MAP_BYTES + 512) throw Error('Read failed')
  const record = recordSchema.parse(JSON.parse(await result.data.text()))
  return { slot: file.slot, revision: file.revision, token: record.token,
    savedAt: record.savedAt, map: readMap(record.map), mapId: record.mapId ?? null }
}

/** Write the next revision of one map and tidy the oldest. The only place a revision is written, for
 * the owner and for a team member the owner lets edit. The caller has already checked who is asking and
 * that `prior` is the latest revision; the upload refuses to overwrite, so two saves cannot both win. */
async function writeRevision(docs: Docs, prefix: string, files: File[], capacity: MapCapacity,
  { slot, prior, mapId, map }: { slot: number; prior: Head | null; mapId: string | null; map: Mindmap }): Promise<Reply> {
  const history = files.filter(f => f.slot === slot)
  const KEEP = versionsToKeep(capacity, history.length)
  if (history.length > KEEP) {
    const old = await docs.remove(history.slice(KEEP).map(f => f.path))
    if (old.error || old.data?.length !== history.length - KEEP) return fail(unavailable)
    history.splice(KEEP)
  }
  const revision = revisionSchema.parse((prior?.revision ?? 0) + 1)
  const entry: Entry = { slot, revision, token: randomUUID(), savedAt: new Date().toISOString(),
    map: readMap(map), mapId: mapId ?? randomUUID() }
  // A link left behind by a map that used this slot before must not reach the new map.
  // Immutable revision names make concurrent edits contend for the same write.
  const path = prefix + '/' + slot + '-' + revision + '.txt'
  const result = await docs.upload(path, text(entry), upload)
  if (result.error) {
    // Two tabs with the same starting point reach here together. The one that lost the name
    // gets the winner's copy back, so it can be recovered instead of guessed at.
    const now = prior ? await scan(docs, prefix) : null
    const tip = now?.files.find(f => f.slot === slot)
    if (prior && now && tip?.revision !== prior.revision) return clash(tip ? await readFile(docs, tip) : null)
    return fail('Could not save this revision. Check My maps for changes or export a copy.')
  }
  let trimFailed = false
  if (history.length === KEEP) {
    try {
      const removed = await docs.remove([history[KEEP - 1].path])
      trimFailed = !!removed.error || removed.data?.length !== 1
    } catch { trimFailed = true }
  }
  return { type: 'save', entry, trimFailed }
}

// Both studios use the same authenticated, private-only storage boundary. Only
// these server-side operations ever see the bucket client.
async function privateStudioOwner(profileId: string) {
  const user = await getCachedUser()
  if (!user || !z.string().uuid().safeParse(user.id).success || !profileId || await getMyProfileId() !== profileId)
    return 'signed-out' as const
  const storage = createAdminClient().storage
  const bucket = await storage.getBucket(LIBRARY_FILES_BUCKET)
  if (bucket.error || bucket.data?.public !== false) return null
  return { user, docs: storage.from(LIBRARY_FILES_BUCKET), public: bucket.data.public }
}

/** The QR server action gets only the signed-in user's portable text files.
 * It cannot request a different folder, a signed URL, an overwrite or a map. */
export async function privateQrFiles(profile: string) {
  const owner = await privateStudioOwner(profile)
  if (!owner || owner === 'signed-out') return null
  const { docs, user } = owner
  const prefix = 'qr-studio/' + user.id
  function path(name: string) {
    if (!/^[a-f0-9]{64}\.txt$/.test(name)) throw Error('Invalid design key')
    return prefix + '/' + name
  }
  return {
    prefix, public: owner.public,
    list: () => docs.list(prefix, {limit:101}),
    read: (name: string) => docs.download(path(name)),
    remove: (name: string) => docs.remove([path(name)]),
    add: (name: string, content: string, options: {upsert: false}) => {
      if (content.length > 8192 || options.upsert !== false) throw Error('Invalid design')
      return docs.upload(path(name), new Blob([content], {type:'text/plain'}), upload)
    },
  }
}

/** Private text documents, no asset rows, signed links or client-supplied paths. Authenticate
 * each action again. The profile comparison catches account switches in a second tab.
 *
 * WHY THE SERVICE-ROLE CLIENT (check:admin-client). The `library-files` bucket has no storage
 * policy for signed-in or anonymous callers, on purpose: a member's own session cannot list, read,
 * write or delete anything in it, so a session-scoped read is not possible without first adding a
 * policy that would open the bucket to direct calls. Every path here is built on the server from
 * the verified account id, never from input. Denial for the wrong actor is proven twice: in
 * private-maps.test.ts ("Direct calls from another account") and on real PostgreSQL in
 * test/local-db/mindmap_storage.py (another member, the owner calling directly, and anonymous). */
export async function privateMaps(profileId: string, request: Request): Promise<Reply> {
  try {
    const owner = await privateStudioOwner(profileId)
    if (owner === 'signed-out') return fail(signInAgain)
    if (!owner) return fail(unavailable)
    const { user, docs } = owner
    const prefix = 'mindmap-studio/' + user.id
    const found = await scan(docs, prefix)
    if (!found) return fail(unavailable)
    const { files, shares, teams } = found
    // Asked again on every call, for the signed-in account only. Never taken from the browser.
    const capacity = await mapCapacity(user.id)
    const group = (slot: number) => files.filter(file => file.slot === slot)
    const read = (file: File) => readFile(docs, file)
    if (request.type === 'list') {
      const slots = [...new Set(files.map(f => f.slot))]
      const spaces = (await listSeatedSpaces(profileId)).map(({ id, name }) => ({ id, name }))
      const items = await Promise.all(slots.map(async slot => {
        const versions = group(slot)
        const { token, savedAt, revision, map } = await read(versions[0])
        const held = teams.get(slot)?.[0]
        return { slot, token, savedAt, revision, title: map.ideas[0].label, revisions: versions.map(f => f.revision),
          shared: shares.has(slot), team: held ? { ...spaces.find(s => s.id === held.spaceId) ?? { id: held.spaceId, name: '' }, access: await teamRole(docs, held) } : null }
      }))
      return { type: 'list', items: items.sort((a, b) => b.savedAt.localeCompare(a.savedAt)), capacity, spaces }
    }
    if (request.type === 'read') {
      const match = group(slotSchema.parse(request.slot)).find(f => f.revision === request.revision)
      return match ? { type: 'read', entry: await read(match) } : fail(stale)
    }
    if (request.type === 'unshare') {
      // Removing the one file is the whole revocation. A repeat finds nothing and still reports off.
      const path = shares.get(slotSchema.parse(request.slot))
      if (path && !await closeLink(docs, prefix, path)) return fail('Could not confirm the link is off. Reopen My maps to check.')
      return { type: 'unshare', slot: request.slot }
    }
    if (request.type === 'unteam') {
      if (!await closeTeams(docs, teams.get(slotSchema.parse(request.slot)))) return fail(teamUnsure)
      return { type: 'team', slot: request.slot, space: null }
    }
    if (request.type !== 'team' && request.type !== 'remove' && request.type !== 'save' && request.type !== 'share' && request.type !== 'rotate') return fail(unavailable)
    const prior = request.head === null ? null : headSchema.parse(request.head)
    let mapId: string | null = null
    if (prior) {
      const [tip] = group(prior.slot)
      const latest = tip ? await read(tip) : null
      if (!latest || latest.revision !== prior.revision || latest.token !== prior.token) {
        return request.type === 'save' ? clash(latest) : fail(stale)
      }
      mapId = latest.mapId
    }
    if (request.type === 'team') {
      if (!prior) return fail(stale)
      if (!mapId) return fail('Save this map once more, then share it with a Space.')
      const access = await getCurrentTeamAccess(spaceIdOf(request.spaceId))
      if (!access || access.actor !== profileId) return fail('You are not on that Space\'s team right now. Nothing was shared.')
      const { space } = access
      const role = roleSchema.parse(request.access)
      if (!await closeTeams(docs, teams.get(prior.slot))) return fail(teamUnsure)
      const there = await docs.list(TEAMS + '/' + space.id, { limit: TEAM_LIMIT })
      if (there.error || !there.data) return fail(unavailable)
      if (there.data.length >= TEAM_LIMIT) return fail('That Space already has ' + TEAM_LIMIT + ' shared maps. Nothing was shared.')
      const marker = { spaceId: space.id, mapId, path: prefix + '/' + teamName(prior.slot, space.id, mapId) }
      const createdAt = new Date().toISOString()
      const marked = await docs.upload(marker.path, text({ createdAt, access: role }), upload)
      const listed = marked.error ? marked
        : await docs.upload(teamPath(space.id, mapId), text({ owner: user.id, profile: profileId, slot: prior.slot }), upload)
      if (listed.error) {
        if (!marked.error) await closeTeams(docs, [marker])
        return fail('Could not share this map. Reopen My maps to check, then try again.')
      }
      return { type: 'team', slot: prior.slot, space: { id: space.id, name: space.brandName ?? space.name, access: role } }
    }
    if (request.type === 'share' || request.type === 'rotate') {
      if (!prior) return fail(stale)
      if (!mapId) return fail('Save this map once more, then create the link.')
      const current = shares.get(prior.slot)
      if (current && request.type === 'share') return fail('This map already has a link. Turn it off or replace it to make a new one.')
      // Replacing closes the old link before a new one exists. If that cannot be confirmed, stop.
      if (current && !await closeLink(docs, prefix, current, true)) return fail('Could not confirm the old link is off. Reopen My maps to check.')
      const token = randomBytes(32).toString('base64url')
      const sharePath = prefix + '/share-' + prior.slot + '.txt'
      // The fixed name lets one link exist per map. A second tab loses this write.
      const made = await docs.upload(sharePath, text({ mapId, digest: digestOf(token), createdAt: new Date().toISOString() }), upload)
      if (made.error) return fail('Could not create the link. Reopen My maps and try again.')
      // The index entry is written before the lookup file, so a lookup file never exists that the
      // owner's folder does not name. Without both, the link could never open or be cleaned up:
      // take the half-made link away again.
      const digest = digestOf(token)
      const entryPath = prefix + '/' + indexName(digest)
      const entered = await docs.upload(entryPath, text({ createdAt: new Date().toISOString() }), upload)
      const indexed = entered.error ? entered
        : await docs.upload(linkPath(digest), text(seal(token, { owner: user.id, slot: prior.slot })), upload)
      if (indexed.error) {
        await docs.remove([sharePath, ...(entered.error ? [] : [entryPath])]).catch(() => null)
        return fail('Could not create the link. Reopen My maps and try again.')
      }
      return { type: 'share', slot: prior.slot, link: token }
    }
    if (request.type === 'remove') {
      if (!prior) return fail(stale)
      // The view link goes first, so a removed map is never left reachable.
      if (!await closeTeams(docs, teams.get(prior.slot))) return fail(teamUnsure)
      const linked = shares.get(prior.slot)
      const digest = linked ? await readShare(docs, linked).then(share => share.digest, () => null) : null
      const paths = [...(linked ? [linked] : []), ...group(prior.slot).map(f => f.path)]
      const removed = await docs.remove(paths)
      if (removed.error || removed.data?.length !== paths.length) return fail('Could not confirm removal. Reopen My maps to see the saved versions.')
      await forget(docs, prefix, digest)
      return { type: 'remove' }
    }
    let slot = prior?.slot ?? 1
    if (!prior) {
      // A new map needs a free place within the allowance. Counting the maps, not the place
      // numbers, means maps kept from a larger allowance stay and still count against this one.
      // With fewer maps than the allowance, the lowest free place is always inside it.
      const held = new Set(files.map(f => f.slot)).size
      while (slot <= MAX_SLOTS && group(slot).length > 0) slot++
      if (held >= capacity.maps || slot > MAX_SLOTS) {
        return fail('You have ' + held + ' saved maps. Export a copy before removing a map to make room.')
      }
    }
    if (!prior && shares.has(slot) && !await closeLink(docs, prefix, shares.get(slot)!)) return fail(unavailable)
    if (!prior && !await closeTeams(docs, teams.get(slot))) return fail(unavailable)
    return writeRevision(docs, prefix, files, capacity, { slot, prior, mapId, map: request.map })
  } catch {
    return fail(unavailable)
  }
}

export type SharedMap = { title: string; savedAt: string; map: Mindmap }
/** Open a view link. The viewer must be signed in and receives the latest saved revision, read
 * only. Every refusal looks the same and says nothing about whether a map exists: an unknown or
 * old-format link, a link turned off or replaced, a removed map, or a different map now saved in
 * that place. Nothing returned, thrown or logged here names the owner. */
export async function sharedMap(link: string): Promise<SharedMap | null> {
  try {
    if (typeof link !== 'string' || !linkPattern.test(link) || !await getCachedUser()) return null
    const storage = createAdminClient().storage
    const bucket = await storage.getBucket(LIBRARY_FILES_BUCKET)
    if (bucket.error || bucket.data?.public !== false) return null
    const docs = storage.from(LIBRARY_FILES_BUCKET)
    const digest = digestOf(link)
    const lookup = await docs.download(linkPath(digest))
    if (lookup.error || !lookup.data || lookup.data.size > 1024) return null
    const pointer = unseal(link, JSON.parse(await lookup.data.text()))
    const found = await scan(docs, 'mindmap-studio/' + pointer.owner)
    const path = found?.shares.get(pointer.slot)
    const tip = found?.files.find(f => f.slot === pointer.slot)
    if (!path || !tip) return null
    // The owner's link file decides. Turning a link off removes it, and then nothing below runs.
    const share = await readShare(docs, path)
    if (!timingSafeEqual(Buffer.from(share.digest, 'hex'), Buffer.from(digest, 'hex'))) return null
    const entry = await readFile(docs, tip)
    if (entry.mapId !== share.mapId) return null
    return { title: entry.map.ideas[0].label, savedAt: entry.savedAt, map: entry.map }
  } catch {
    return null
  }
}

const teamPointerSchema = z.object({ owner: z.string().uuid(), profile: z.string().min(1), slot: slotSchema }).strict()
export type TeamMap = SharedMap & {
  mapId: string
  /** Present only when the owner lets this Space's team edit: what a save has to name. */
  edit: Head | null
}
export type TeamMaps =
  | { state: 'ready'; space: MapSpace; maps: TeamMap[] }
  /** Not on this Space's team, or the Space is not active. Says nothing about what it holds. */
  | { state: 'denied' }
  | { state: 'unavailable' }

/** The files behind one shared map, for a caller whose own seat is already checked. Null when it
 * should not be shown: sharing was turned off, the map was removed or replaced, its files cannot be
 * read, or its owner is no longer on the team. */
async function openTeamMap(docs: Docs, spaceId: string, mapId: string) {
  try {
    const lookup = await docs.download(teamPath(spaceId, mapId))
    if (lookup.error || !lookup.data || lookup.data.size > 512) return null
    const pointer = teamPointerSchema.parse(JSON.parse(await lookup.data.text()))
    // The profile id is our own record of who shared it, never a request value.
    if (!await teamAccessFor(spaceId, pointer.profile)) return null
    const found = await scan(docs, 'mindmap-studio/' + pointer.owner)
    const marker = found?.teams.get(pointer.slot)?.find(t => t.spaceId === spaceId && t.mapId === mapId)
    if (!found || !marker) return null
    const tip = found.files.find(f => f.slot === pointer.slot)
    if (!tip) return null
    const entry = await readFile(docs, tip)
    return entry.mapId === mapId ? { owner: pointer.owner, files: found.files, entry, access: await teamRole(docs, marker) } : null
  } catch {
    return null
  }
}

async function readTeamMap(docs: Docs, spaceId: string, mapId: string): Promise<TeamMap | null> {
  const found = await openTeamMap(docs, spaceId, mapId)
  if (!found) return null
  const { slot, revision, token, map, savedAt } = found.entry
  return { mapId, title: map.ideas[0].label, savedAt, map, edit: found.access === 'edit' ? { slot, revision, token } : null }
}

/** The maps shared with one Space, for a member of its team, or just one of them. The seat is
 * read again after the files, so someone removed while this ran gets nothing. */
export async function teamMaps(space: string, only?: string): Promise<TeamMaps> {
  try {
    const wanted = z.string().uuid().safeParse(space)
    const one = z.string().uuid().optional().safeParse(only)
    if (!wanted.success || !one.success) return { state: 'denied' }
    const spaceId = wanted.data.toLowerCase()
    if (!await getCurrentTeamAccess(spaceId)) return { state: 'denied' }
    const storage = createAdminClient().storage
    const bucket = await storage.getBucket(LIBRARY_FILES_BUCKET)
    if (bucket.error || bucket.data?.public !== false) return { state: 'unavailable' }
    const docs = storage.from(LIBRARY_FILES_BUCKET)
    let mapIds = one.data ? [one.data.toLowerCase()] : []
    if (!one.data) {
      const { data, error } = await docs.list(TEAMS + '/' + spaceId, { limit: LIST_LIMIT })
      if (error || !data) return { state: 'unavailable' }
      mapIds = data.map(row => row.name.replace(/\.txt$/, '')).filter(id => z.string().uuid().safeParse(id).success)
    }
    const maps = (await Promise.all(mapIds.map(id => readTeamMap(docs, spaceId, id)))).filter(m => m !== null)
    const access = await getCurrentTeamAccess(spaceId)
    if (!access) return { state: 'denied' }
    return { state: 'ready', space: { id: spaceId, name: access.space.brandName ?? access.space.name },
      maps: maps.sort((a, b) => b.savedAt.localeCompare(a.savedAt)) }
  } catch {
    return { state: 'unavailable' }
  }
}

const teamGone = 'You can no longer edit this map. Your changes are still on this page. Export a copy to keep them.'
/** Save a teammate's change to a map its owner lets the Space's team edit. The new revision goes in the
 * OWNER's folder, so the map stays the owner's: it counts toward their history and is erased with their
 * account. Everything is read again here: the caller's seat, the owner's seat, that sharing is still on
 * and still allows editing, and that nobody saved in between. */
export async function saveTeamMap(space: string, map: string, head: Head, next: Mindmap): Promise<Reply> {
  try {
    const spaceId = spaceIdOf(space)
    const mapId = spaceIdOf(map)
    const prior = headSchema.parse(head)
    if (!await getCurrentTeamAccess(spaceId)) return fail(teamGone)
    const storage = createAdminClient().storage
    const bucket = await storage.getBucket(LIBRARY_FILES_BUCKET)
    if (bucket.error || bucket.data?.public !== false) return fail(unavailable)
    const docs = storage.from(LIBRARY_FILES_BUCKET)
    const found = await openTeamMap(docs, spaceId, mapId)
    if (!found || found.access !== 'edit') return fail(teamGone)
    const { entry, owner, files } = found
    if (entry.slot !== prior.slot || entry.revision !== prior.revision || entry.token !== prior.token) return clash(entry)
    const capacity = await mapCapacity(owner)
    // Last look before the write, so someone taken off the team while this ran changes nothing.
    if (!await getCurrentTeamAccess(spaceId)) return fail(teamGone)
    return await writeRevision(docs, 'mindmap-studio/' + owner, files, capacity, { slot: entry.slot, prior, mapId, map: next })
  } catch {
    return fail(unavailable)
  }
}
