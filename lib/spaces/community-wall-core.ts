// THE COMMUNITY WALL, CLIENT-SAFE LEAF (LIVE-2095). No imports, no database: the wall composer (a
// client component) needs the arrivals shape and the sentence, and nothing else from
// lib/spaces/community-wall.ts, which reaches the service-role client. Re-exported from there so
// no server caller changes.

export type WallArrival = {
  profileId: string
  displayName: string
  handle: string | null
  avatarUrl: string | null
  joinedAt: string
}

/** "Sunny and Jonah just joined" / "Sunny, Jonah and 3 others just joined". PURE. */
export function arrivalsSentence(names: readonly string[]): string {
  const first = names.map((n) => n.trim().split(/\s+/)[0] || 'Someone').filter(Boolean)
  if (first.length === 0) return ''
  if (first.length === 1) return `${first[0]} just joined`
  if (first.length === 2) return `${first[0]} and ${first[1]} just joined`
  if (first.length === 3) return `${first[0]}, ${first[1]} and ${first[2]} just joined`
  return `${first[0]}, ${first[1]} and ${first.length - 2} others just joined`
}

/** What a viewer who may not post sees next to the box, and the one button that would let them. */
export type WallPostNote = { text: string; action: 'sign-in' | 'follow' | 'join' | null }

/**
 * THE "WHY CAN'T I POST" NOTE (LIVE-3948). A viewer who reads the wall but may not post gets one plain
 * sentence saying what posting here takes, and a button only when that button would actually let them
 * post (or, for a visitor, at least follow along). It mirrors private.can_post_space_wall: the team
 * always; a paying member when post access is 'members'; a follower only when the owner lets
 * followers interact. `hasTiers` is whether the Space sells any membership at all: without one,
 * "join" is a dead end and is never offered. PURE.
 */
export function wallPostNote(args: {
  standing: string
  postAccess: 'team' | 'members'
  followersInteract: boolean
  hasTiers: boolean
  brandName: string
}): WallPostNote {
  const { standing, postAccess, followersInteract, hasTiers, brandName } = args
  const membersMayPost = postAccess === 'members' && hasTiers
  const teamOnly = `Right now only the ${brandName} team posts here.`

  if (standing === 'signed-out') {
    if (followersInteract) return { text: `Sign in and follow ${brandName} to post here.`, action: 'sign-in' }
    if (membersMayPost) return { text: `Posting here is for ${brandName} members. Sign in to see how to join.`, action: 'sign-in' }
    return { text: teamOnly, action: 'sign-in' }
  }
  if (standing === 'visitor') {
    if (followersInteract) return { text: `Follow ${brandName} to post here.`, action: 'follow' }
    if (membersMayPost) return { text: `Posting here is for ${brandName} members. Following is not enough.`, action: 'join' }
    return { text: `${teamOnly} Follow to see what they share.`, action: 'follow' }
  }
  if (standing === 'follower') {
    if (membersMayPost) return { text: `You follow ${brandName}. Posting here is for members, so join to post.`, action: 'join' }
    return { text: `You follow ${brandName}. ${teamOnly}`, action: null }
  }
  // A member on a wall the owner keeps for the team, or anyone else the policy turns away.
  return { text: teamOnly, action: null }
}
