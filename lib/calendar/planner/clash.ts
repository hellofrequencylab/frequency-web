import { lastDay } from './days'
import type { PlannerItem } from './types'

// CLASHES. An item clashes when it overlaps an unavailable span. The prototype compared dates only
// and mutated every item on every render; this returns a Set the caller memoises.
//
// One refinement on the prototype: when BOTH sides are timed on a single day, the times must overlap
// too, so a 9 AM class does not clash with a 2 PM block. Anything with a day-wide side (all day, or
// a run of days) clashes on the dates alone, as before.

const hasTime = (it: Pick<PlannerItem, 'startMin' | 'end'>) => it.startMin != null && !it.end

/** True when `item` overlaps the unavailable span `block`. */
export function overlapsUnavailable(item: PlannerItem, block: PlannerItem): boolean {
  if (lastDay(item) < block.date || item.date > lastDay(block)) return false
  if (hasTime(item) && hasTime(block) && item.date === block.date) {
    const itemEnd = item.startMin! + Math.max(item.durMin, 1)
    const blockEnd = block.startMin! + Math.max(block.durMin, 1)
    return item.startMin! < blockEnd && block.startMin! < itemEnd
  }
  return true
}

/** The ids of items that overlap unavailable time. Unavailable and cancelled items never clash. */
export function findClashes(items: readonly PlannerItem[]): Set<string> {
  const blocks = items.filter((i) => i.kind === 'unavailable')
  const out = new Set<string>()
  if (blocks.length === 0) return out
  for (const it of items) {
    if (it.kind === 'unavailable' || it.kind === 'cancelled') continue
    if (blocks.some((b) => overlapsUnavailable(it, b))) out.add(it.id)
  }
  return out
}

/** Preview the affected entries without changing the grid. Moving a closure can also
 * cover an existing appointment. Report only records present in the current calendar. */
export function reviewMove(
  items: readonly PlannerItem[],
  changes: readonly {id: string; after: Pick<PlannerItem,'date'|'end'|'startMin'|'durMin'>}[],
) {
  if (!changes.length) return []
  const proposed = new Map(changes.map(row=>[row.id,row.after]))
  const after = items.map(item=>proposed.has(item.id) ? {...item,...proposed.get(item.id)} : item)
  const closed = after.filter(item=>item.kind==='unavailable')
  const movingBlocks = closed.filter(item=>proposed.has(item.id))
  const collisions: {id:string; title:string; date:string}[] = []
  for (const item of after) {
    if (item.kind==='cancelled') continue
    if (item.kind==='unavailable') {
      // A team meeting moved onto a booked session: both hold a time, so say which one it lands on. A closure
      // or an all-day block over other blocks is how a day is closed, so that stays quiet (LIVE-4726).
      if (!proposed.has(item.id) || !hasTime(item)) continue
      for (const block of closed) {
        if (proposed.has(block.id) || !hasTime(block) || collisions.some(row=>row.id===block.id)) continue
        if (overlapsUnavailable(item,block)) collisions.push({id:block.id,title:block.title,date:block.date})
      }
      continue
    }
    const blocks = proposed.has(item.id) ? closed : movingBlocks
    if (blocks.some(block=>overlapsUnavailable(item,block))) {
      collisions.push({id:item.id,title:item.title,date:item.date})
    }
    // A booked session and a team meeting are both `private` and both hold people's time, so moving one
    // onto the other names the one it lands on (LIVE-4734). All-day notes hold no hour and stay quiet.
    if (item.kind!=='private' || !proposed.has(item.id) || !hasTime(item)) continue
    for (const other of after) {
      if (other.kind!=='private' || proposed.has(other.id) || !hasTime(other) || collisions.some(row=>row.id===other.id)) continue
      if (overlapsUnavailable(item,other)) collisions.push({id:other.id,title:other.title,date:other.date})
    }
  }
  return collisions
}

// A same-day alternative keeps the duration, avoids every visible commitment
// (including another appointment), and never squeezes a meeting past midnight.
export function nearbyTimes(
  items: readonly PlannerItem[],
  moving: PlannerItem,
  after: Pick<PlannerItem, 'date' | 'startMin' | 'durMin' | 'end'>,
) {
  if (after.startMin == null || after.end || after.durMin <= 0 || moving.series) return []
  const busy = items.filter(row => row.id !== moving.id && row.kind !== 'cancelled'
    && row.date <= after.date && lastDay(row) >= after.date)
  const choices: number[] = []
  for (let distance = 15; distance <= 180 && choices.length < 3; distance += 15) {
    for (const startMin of [after.startMin + distance, after.startMin - distance]) {
      if (startMin < 0 || startMin + after.durMin > 1439 || (moving.date === after.date && startMin === moving.startMin)) continue
      if (!busy.some(row => overlapsUnavailable({ ...moving, ...after, startMin }, row))) choices.push(startMin)
    }
  }
  return choices.slice(0, 3)
}
