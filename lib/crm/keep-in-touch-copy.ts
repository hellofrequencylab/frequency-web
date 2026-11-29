// LIVE-2590: the one question a Space's free Journey or Practice asks. PURE, with no imports, so the
// public Journey widgets and the client Adopt button can render it without pulling in the CRM's
// server code. lib/crm/lead-capture.ts stores the same words on the permission record, so the page
// and the record always agree.

/** "Let <Space> keep in touch?" with the Space's name, or "this Space" when it has none. */
export function keepInTouchQuestion(spaceName: string | null | undefined): string {
  const name = (spaceName ?? '').replace(/\s+/g, ' ').trim() || 'this Space'
  return `Let ${name} keep in touch?`
}
