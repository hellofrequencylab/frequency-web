'use client'

import { createContext, useContext } from 'react'

// WHERE THE WRITER IS OPEN (EMAIL-244). On the Email app's write page there is no host: Back is a link to Emails and
// a send goes back to the Emails list. In the contact panel's popup the host closes the popup instead, so Back and a
// held send leave the owner on the contact they were looking at.

export interface WriterHost {
  close: () => void
}

const HostContext = createContext<WriterHost | null>(null)

export const WriterHostProvider = HostContext.Provider

/** The popup the writer is open in, or null on the Email app's own page. */
export function useWriterHost(): WriterHost | null {
  return useContext(HostContext)
}
