'use server'

// "Load older messages" for a direct conversation and a room. Every read runs on the caller's own session,
// so the row policies the page relies on (am_participant, rooms_read, room_messages_read) decide here too,
// and each action asks the page's own membership question again: someone who left since the page opened
// gets nothing more.

import { createClient } from '@/lib/supabase/server'
import { getMyProfileId } from '@/lib/auth'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { beforeCursor, THREAD_PAGE, type OlderCursor } from '@/lib/messages/older'
import { canReadRoom, type RoomVisibility } from '@/lib/messages/room-access'
import type { DockDmMessage, DockPeer, DockRoomMessage } from './popover-actions'

export interface OlderPage<M> { messages: M[]; hasMore: boolean }
const RETRY = 'Older messages could not be loaded. Try again.'

export async function loadOlderDmMessages(conversationId: string, before: OlderCursor): Promise<ActionResult<OlderPage<DockDmMessage>>> {
  const filter = beforeCursor(before)
  if (!filter || typeof conversationId !== 'string') return fail(RETRY)
  const myProfileId = await getMyProfileId()
  if (!myProfileId) return fail('Sign in to read this conversation.')
  const supabase = await createClient()
  const [seat, rows] = await Promise.all([
    supabase.from('conversation_participants').select('profile_id').eq('conversation_id', conversationId).eq('profile_id', myProfileId).maybeSingle(),
    supabase.from('messages').select('id, conversation_id, sender_id, body, created_at').eq('conversation_id', conversationId).or(filter)
      .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(THREAD_PAGE + 1),
  ])
  if (seat.error || rows.error) return fail(RETRY)
  if (!seat.data) return fail('You are no longer in this conversation.')
  return ok(page(rows.data as unknown as DockDmMessage[]))
}

export async function loadOlderRoomMessages(roomId: string, before: OlderCursor): Promise<ActionResult<OlderPage<DockRoomMessage>>> {
  const filter = beforeCursor(before)
  if (!filter || typeof roomId !== 'string') return fail(RETRY)
  const myProfileId = await getMyProfileId()
  if (!myProfileId) return fail('Sign in to read this room.')
  const supabase = await createClient()
  const [room, seat, rows] = await Promise.all([
    supabase.from('rooms').select('id, visibility').eq('id', roomId).maybeSingle(),
    supabase.from('room_members').select('room_id').eq('room_id', roomId).eq('profile_id', myProfileId).maybeSingle(),
    supabase.from('room_messages').select('id, room_id, author_id, body, created_at').eq('room_id', roomId).or(filter)
      .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(THREAD_PAGE + 1),
  ])
  if (room.error || seat.error || rows.error) return fail(RETRY)
  if (!room.data || !canReadRoom({ visibility: room.data.visibility as RoomVisibility, isMember: !!seat.data })) return fail('Join this room to read it.')
  const { messages, hasMore } = page(rows.data as unknown as Omit<DockRoomMessage, 'author'>[])

  // Names as the page finds them: the room's visible roster first (it reaches people the caller's own
  // profile policy hides), then the public profile of anyone who is not on it, like a Channel's authors.
  const people = new Map<string, DockPeer>()
  if (messages.length) {
    const { data: members } = await supabase.rpc('visible_room_member_profiles', { _room_id: roomId })
    for (const m of (members ?? []) as DockPeer[]) people.set(m.id, { id: m.id, display_name: m.display_name, handle: m.handle, avatar_url: m.avatar_url })
    const missing = [...new Set(messages.map(m => m.author_id))].filter(id => !people.has(id))
    if (missing.length) {
      const { data: authors } = await supabase.from('profiles').select('id, display_name, handle, avatar_url').in('id', missing)
      for (const a of (authors ?? []) as DockPeer[]) people.set(a.id, a)
    }
  }
  return ok({ messages: messages.map(m => ({ ...m, author: people.get(m.author_id) ?? null })), hasMore })
}

/** One row past the page says there is more; the page itself goes back oldest first, as a thread reads. */
function page<M>(rows: M[]): OlderPage<M> {
  return { messages: rows.slice(0, THREAD_PAGE).reverse(), hasMore: rows.length > THREAD_PAGE }
}
