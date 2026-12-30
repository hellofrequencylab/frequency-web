'use client'

import { createContext } from 'react'
import type { Publisher } from '@/lib/feature-builder/publication'

export const PublicationContext = createContext<Publisher | null>(null)

export function PublicationReview({ value, children }: { value: Publisher | null; children: React.ReactNode }) {
  return <PublicationContext.Provider value={value}>{children}</PublicationContext.Provider>
}
