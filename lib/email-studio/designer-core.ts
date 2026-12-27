// THE EMAIL DESIGNER, REDESIGNED (EMAIL-174, screens D3, D4, D5). Pure helpers the designer view reads, kept
// apart from React so they test without a DOM. Voice canon: no em dashes.

/** One row of the add menu: a block to place, or a saved section to drop in. */
export interface AddMenuItem {
  kind: 'block' | 'saved'
  id: string
  label: string
  note: string
}

/** The add menu (the / menu in D3): every block that can still go in, then saved sections, filtered by what
 *  was typed. Matches the start of any word in the label or the note, ignoring case. */
export function addMenuItems(
  blocks: readonly { id: string; label: string; description?: string }[],
  saved: readonly { id: string; name: string; type: string; placeable: boolean }[],
  query: string,
): AddMenuItem[] {
  const q = query.trim().toLowerCase()
  const hit = (text: string) => !q || text.toLowerCase().split(/[^a-z0-9]+/).some((w) => w.startsWith(q)) || text.toLowerCase().includes(q)
  const out: AddMenuItem[] = []
  for (const b of blocks) {
    const note = b.description ?? ''
    if (hit(b.label) || hit(note)) out.push({ kind: 'block', id: b.id, label: b.label, note })
  }
  for (const s of saved) {
    if (!s.placeable) continue
    if (hit(s.name)) out.push({ kind: 'saved', id: s.id, label: s.name, note: 'Saved for other emails' })
  }
  return out
}

/** The line under the title in the designer header: "Draft. Saved just now" (D3). */
export function designerStatusLine(status: string, saving: boolean): string {
  const word = status === 'scheduled' ? 'Scheduled' : status === 'sent' ? 'Sent' : status === 'sending' ? 'Sending' : 'Draft'
  return saving ? `${word}. Saving` : `${word}. Saved just now`
}

/** Move the highlighted add-menu row with the arrow keys, wrapping at both ends. */
export function stepIndex(current: number, delta: 1 | -1, length: number): number {
  if (length <= 0) return 0
  return (current + delta + length) % length
}
