/**
 * Tells a lister that staff put their listing back after a takedown, on the notification router, so their own
 * switches and the outbox retry apply. The caller sends it only for the one undo the database counted, so a
 * double click or a second member of staff never tells them twice. Best-effort: the listing is already back,
 * so a failed notice is logged and never undoes it.
 */
import { routeNotification } from '@/lib/notifications/router'
import { listerOfListing, type PutBackOutcome } from '@/lib/commerce/reports'

/** What the lister reads. A listing returns to the status they had left it in, so the words follow it. */
function copy(outcome: PutBackOutcome, title: string): { title: string; body: string } {
  const undone = `We reviewed "${title}" again and undid the takedown.`
  if (outcome === 'active') return { title: 'Your listing is back up', body: `${undone} It is live again.` }
  return {
    title: 'Your listing was cleared',
    body: `${undone} It is still ${outcome === 'claimed' ? 'marked as taken' : 'closed'}, as you left it. Reopen it from its edit page when you are ready.`,
  }
}

export async function notifyListingRestored(listingId: string, outcome: PutBackOutcome, actorId: string | null): Promise<void> {
  if (outcome === 'changed' || outcome === 'gone') return
  try {
    const listing = await listerOfListing(listingId)
    if (!listing?.listerId || listing.listerId === actorId) return
    await routeNotification('listing.restored', { profileId: listing.listerId }, {
      ...copy(outcome, listing.title),
      url: listing.path,
      tag: `listing-restored:${listingId}`,
      referenceType: listing.referenceType,
      referenceId: listingId,
    })
  } catch (err) {
    console.error('[listing-restored] could not tell the lister', listingId, err)
  }
}
