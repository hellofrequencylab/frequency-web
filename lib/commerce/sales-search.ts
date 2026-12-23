// SEARCH THE WHOLE SALES ARCHIVE. Server-only. The database function finds which sales match
// (supabase/migrations/20270404030000_space_sales_search.sql); the archive's own readers then load those
// rows, so every ownership check and every amount is the one browsing uses.
//
// Three answers, never blurred: a page of matches, `null` when a read failed (the tab says so and offers a
// retry, it never shows zero matches), and 'not-installed' while the database has no such function yet, when
// the tab keeps its older search through one window of sales at a time.

import 'server-only'
import { readSpaceOrderPage, type CommerceOrder } from './orders'
import { SALES_PAGE_SIZE, type OrdersQuery } from './orders-view'
import { findSpaceSales, readTicketDonationPage, type SpaceSale } from './space-sales'

interface SalesSearchPage {
  shop: { rows: CommerceOrder[]; more: boolean }
  other: { rows: SpaceSale[]; more: boolean }
}

export async function searchSpaceSales(spaceId: string, query: OrdersQuery): Promise<SalesSearchPage | null | 'not-installed'> {
  if (!spaceId) return null
  try {
    const data = await findSpaceSales(spaceId, query)
    if (!Array.isArray(data)) return data
    const more = data.length > SALES_PAGE_SIZE
    const hits = data.slice(0, SALES_PAGE_SIZE)
    const ids = (kind: string) => hits.filter((h) => h.kind === kind).map((h) => h.id)
    const orderIds = ids('order')
    const [tickets, donations] = [ids('ticket'), ids('donation')]
    const none = { rows: [], more: false }
    const [shop, ticketRows, donationRows] = await Promise.all([
      orderIds.length ? readSpaceOrderPage(spaceId, 1, orderIds) : none,
      tickets.length ? readTicketDonationPage(spaceId, 1, 'tickets', tickets) : none,
      donations.length ? readTicketDonationPage(spaceId, 1, 'donations', donations) : none,
    ])
    if (!shop || !ticketRows || !donationRows) return null
    // A match that did not load is a missing sale, not a shorter list.
    if (shop.rows.length + ticketRows.rows.length + donationRows.rows.length !== hits.length) return null
    return {
      shop: { rows: shop.rows, more },
      other: { rows: [...ticketRows.rows, ...donationRows.rows], more: false },
    }
  } catch (error) {
    console.error('[commerce/sales-search] search failed:', error)
    return null
  }
}
