// SCANS WAITING TO SEND. When the server does not answer, the door scanner keeps the scan on the phone and
// sends it later. One storage key per scan, so two tabs never overwrite each other's list, and a scan leaves
// only after the server has decided it. Nothing here admits anyone.

import { tokenFromScan } from './ticket-token'

export interface QueuedScan {
  /** Made on the phone. The server decides each id once, so sending twice is safe. */
  id: string
  eventId: string
  token: string
  scannedAt: string
  shift: string | null
}

const PREFIX = 'door-scan:v1:'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Fires on this tab when the list changes; `storage` covers the others. */
export const DOOR_QUEUE_EVENT = 'door-queue-changed'

const changed = () => {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(DOOR_QUEUE_EVENT))
}

export function listQueuedScans(store: Storage, eventId?: string): QueuedScan[] {
  const out: QueuedScan[] = []
  try {
    for (let i = 0; i < store.length; i++) {
      const key = store.key(i)
      if (!key?.startsWith(PREFIX)) continue
      try {
        const s = JSON.parse(store.getItem(key) ?? '') as QueuedScan
        const whole = s && UUID.test(s.id) && UUID.test(s.eventId) && tokenFromScan(s.token) && !Number.isNaN(Date.parse(s.scannedAt))
        if (whole && (!eventId || s.eventId === eventId)) out.push(s)
      } catch {
        // Not ours to read. Leave it.
      }
    }
  } catch {
    return []
  }
  return out.sort((a, b) => a.scannedAt.localeCompare(b.scannedAt))
}

type QueueResult = { kind: 'saved' } | { kind: 'repeat'; at: string } | { kind: 'not_saved' }

/** Keep one scan. A ticket already waiting on this phone is a repeat, never a second entry. */
export function queueScan(store: Storage, scan: QueuedScan): QueueResult {
  const earlier = listQueuedScans(store, scan.eventId).find((s) => s.token === scan.token)
  if (earlier) return { kind: 'repeat', at: earlier.scannedAt }
  try {
    store.setItem(PREFIX + scan.id, JSON.stringify(scan))
  } catch {
    return { kind: 'not_saved' }
  }
  changed()
  return { kind: 'saved' }
}

export function forgetScans(store: Storage, ids: readonly string[]): void {
  for (const id of ids) {
    try {
      store.removeItem(PREFIX + id)
    } catch {
      // It will be sent again, and the server gives the same answer.
    }
  }
  if (ids.length) changed()
}
