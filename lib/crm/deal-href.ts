// WHERE A DEAL OPENS (SCAN-1380). Pure, no imports, so the calendar adapter, the Work rollup and a
// client component can all ask it. The Frequency root Space's pipeline is the Console Pipeline board
// (its deals have a page each, staff-gated); any other Space's deal has its own page under that
// Space's CRM (SCAN-1407), gated like the CRM board itself.

export function dealHref(dealId: string, space: { id: string; slug: string }, rootSpaceId: string | null): string {
  return rootSpaceId && space.id === rootSpaceId
    ? `/admin/crm/pipeline/${dealId}`
    : `/spaces/${space.slug}/crm/deals/${dealId}`
}
