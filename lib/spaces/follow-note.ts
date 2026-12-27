// THE FOLLOW NOTE (EMAIL-136). What a person reads before their follow lets a Space email them (owner ruling
// 2026-12-26 23:38Z: following lets the Space's Autopilot send a welcome, with a note at the follow). One
// function, so the words on the confirm and the words kept as the permission record are the same words.
// Pure and client-safe.

/** The note shown before a follow is confirmed, and stored as its permission record. */
export function followNote(spaceName: string): string {
  const name = (spaceName ?? '').replace(/\s+/g, ' ').trim() || 'This Space'
  return `${name} will see that you follow and may email you, starting with a welcome. You can unsubscribe from any email.`
}
