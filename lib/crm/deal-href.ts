// WHERE A DEAL OPENS (SCAN-1380). Pure, no imports, so the calendar adapter, the Work rollup and a
// client component can all ask it. The Frequency root Space's pipeline is the Console Pipeline board
// (its deals have a page each, staff-gated); any other Space's deal has its own page under that
// Space's CRM (SCAN-1407), gated like the CRM board itself.

export function dealHref(dealId: string, space: { id: string; slug: string }, rootSpaceId: string | null): string {
  return rootSpaceId && space.id === rootSpaceId
    ? `/admin/crm/pipeline/${dealId}`
    : `/spaces/${space.slug}/crm/deals/${dealId}`
}

/** WHERE A DEAL OPENS FROM THE CALENDAR (SCAN-1412, ADR-2001): the Projects page with the deal's side
 *  drawer open, so a close date on the calendar opens the same drawer the Projects page does. The full
 *  deal page (dealHref) stays one link away inside that drawer. */
export function dealDrawerHref(dealId: string, spaceSlug: string): string {
  return `/spaces/${spaceSlug}/settings/plans?kind=deals&deal=${encodeURIComponent(dealId)}`
}
