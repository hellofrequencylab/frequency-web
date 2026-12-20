// The Daniel Tyack kit's page list (LIVE-3162). Its own plain module, never the 'use client' kit: a value imported
// from a client module into a server component is a client reference, not the array, so .includes() throws.
export type DanielTyackPage = 'home' | 'frequency' | 'healer' | 'maker' | 'media' | 'about' | 'contact'
export const DANIEL_TYACK_PAGES: readonly DanielTyackPage[] = ['home', 'frequency', 'healer', 'maker', 'media', 'about', 'contact']

const META: Record<DanielTyackPage, { title: string; description: string }> = {
  home: { title: 'Daniel Tyack · Founder, healer, maker', description: 'Daniel Tyack runs Frequency, leads breathwork and designs by hand in North County San Diego.' },
  frequency: { title: 'Frequency | Daniel Tyack', description: 'Frequency is a local community in North County San Diego for meeting in person and keeping in touch. The beta is open now.' },
  healer: { title: 'Healer | Daniel Tyack', description: 'Breathwork, sits and plain conversation with Daniel Tyack, one to one or in a small group, in North County San Diego or online.' },
  maker: { title: 'Maker | Daniel Tyack', description: 'Brand identity, interiors and custom furniture by Daniel Tyack for healers, studios and small businesses.' },
  media: { title: 'Media kit | Daniel Tyack', description: 'Bio, photos and talk topics for hosts and journalists booking Daniel Tyack.' },
  about: { title: 'About | Daniel Tyack', description: 'Skater, builder, healer, founder. How Daniel Tyack’s work connects.' },
  contact: { title: 'Contact | Daniel Tyack', description: 'Send Daniel Tyack a note about Frequency, a session, a project, or speaking and press.' },
}

/** Title and description for a kit page; siteMetadata adds the canonical and share card it already builds. */
export function danielTyackMeta(page: DanielTyackPage): { title: string; description: string } {
  return META[page]
}
