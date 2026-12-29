import { readInstantCardSnapshot } from '@/lib/cards/instantcard'
import { instantCardOrderingEnabled } from '@/lib/cards/instantcard-order'
import { listPrintQueue } from '@/lib/member-cards/print-actions'
import { PrintQueue } from './print-queue'

// PRINTED CARD QUEUE section (LIVE-4886): reads the queue and InstantCard's shipping methods on the
// server, then hands them to the client queue. Server Component; the page wraps it in Suspense. A failed
// InstantCard sign-in still shows the queue (adding a card never needs InstantCard).
export async function PrintQueueSection() {
  const [queue, snapshot] = await Promise.all([listPrintQueue(), readInstantCardSnapshot()])
  if ('error' in queue) return <p className="text-meta text-muted">{queue.error}</p>
  const shipping = snapshot.ok ? snapshot.shipping.filter((m) => /^\d+$/.test(m.id)) : []
  return <PrintQueue rows={queue.data} orderingOn={instantCardOrderingEnabled()} shipping={shipping} />
}
