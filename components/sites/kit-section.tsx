'use client'

import { createContext, useContext, type ReactNode } from 'react'
import { kitSectionKey } from '@/lib/sites/theme-sections'

// Kit sections (LIVE-4638): the page a kit site is drawing, so each kit Section, Hero and Closer can name itself with a stable
// key (`kit-<page>-<part>`) that the website editor picks and the placement sheet targets (lib/sites/theme-sections.ts).

const KitPageContext = createContext<string | null>(null)

export function KitPage({ page, children }: { page: string; children: ReactNode }) {
  return <KitPageContext.Provider value={page}>{children}</KitPageContext.Provider>
}

/** `data-theme-section` for the kit section named `part` on the current kit page; nothing when the part has no plain name. */
export function useKitSection(...parts: unknown[]): { 'data-theme-section'?: string } {
  const page = useContext(KitPageContext)
  const part = parts.find((value): value is string => typeof value === 'string' && value.trim().length > 0)
  const key = page && part ? kitSectionKey(page, part) : null
  return key ? { 'data-theme-section': key } : {}
}
