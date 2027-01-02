// The workshop imported full URLs for files that ship in this app's public directory.
// Use the local original for both Next image optimization and canvas editing. A browser
// can display the remote photo but cannot necessarily read its bytes from another host.
const WORKSHOP_PHOTO = /^https:\/\/aidentyack\.com(\/sites\/aiden-tyack\/photos\/[a-z0-9-]+\.webp)$/

export function workshopPhotoSource(src: string): string {
  return WORKSHOP_PHOTO.exec(src)?.[1] ?? src
}
