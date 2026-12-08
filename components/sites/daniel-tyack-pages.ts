// The Daniel Tyack kit's page list (LIVE-3162). Its own plain module, never the 'use client' kit: a value imported
// from a client module into a server component is a client reference, not the array, so .includes() throws.
export type DanielTyackPage = 'home' | 'frequency' | 'healer' | 'maker' | 'media' | 'about' | 'contact'
export const DANIEL_TYACK_PAGES: readonly DanielTyackPage[] = ['home', 'frequency', 'healer', 'maker', 'media', 'about', 'contact']
