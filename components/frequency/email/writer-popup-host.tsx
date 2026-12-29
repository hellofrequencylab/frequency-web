'use client'

import dynamic from 'next/dynamic'
import { createContext, useCallback, useContext, useMemo, useState } from 'react'

// THE CONTACT PANEL'S EMAIL POPUP, ITS HOST (EMAIL-244). Message Member on People and Messages > Contacts opens the
// Email app's writer in a popup over the contacts, aimed at that one person. This host is small on purpose: the
// writer, its styles and the 10 second send queue load only the first time the popup opens, and once loaded the
// queue stays on the page, so a send held for its countdown still leaves after the popup closes or another
// contact is picked. Where no host is mounted, Message Member opens the Email app's write page instead.

const EmailWriterPopup = dynamic(() => import('./writer-popup').then((m) => m.EmailWriterPopup), { ssr: false })

/** The Email app's write page for one draft: /spaces/<slug>/email/write/<id>. */
const WRITE_HREF = /^\/spaces\/([^/?#]+)\/email\/write\/([0-9a-f-]{36})$/i

interface WriterPopupOpener {
  /** Open the writer on this write-page address in the popup. False when the address is not one draft's. */
  open: (href: string) => boolean
}

const OpenerContext = createContext<WriterPopupOpener | null>(null)

/** The page's email popup, or null where there is none (the caller then goes to the write page). */
export function useEmailWriterPopup(): WriterPopupOpener | null {
  return useContext(OpenerContext)
}

export function EmailWriterPopupHost({ children }: { children: React.ReactNode }) {
  const [draft, setDraft] = useState<{ slug: string; id: string } | null>(null)
  const [loaded, setLoaded] = useState(false)
  const open = useCallback((href: string) => {
    const m = WRITE_HREF.exec(href)
    if (!m) return false
    setDraft({ slug: decodeURIComponent(m[1]), id: m[2] })
    setLoaded(true)
    return true
  }, [])
  const close = useCallback(() => setDraft(null), [])
  const value = useMemo(() => ({ open }), [open])
  return (
    <OpenerContext.Provider value={value}>
      {children}
      {loaded && <EmailWriterPopup draft={draft} onClose={close} />}
    </OpenerContext.Provider>
  )
}
