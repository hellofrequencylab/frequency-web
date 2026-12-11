'use client'

// THE SUPPORT CHAT LAUNCHER (SCAN-674): the only part of the public contact dock that ships in a
// public page's first-load JS. It is the floating button and nothing else. The panel
// (./support-chat-widget.tsx) reaches @supabase/supabase-js through its auth probe, the Broadcast
// hook and the typing indicator (~57 KB gzip, the weight components/layout/marketing-header.tsx
// records removing from every marketing page), so it is mounted through next/dynamic: fetched when a
// visitor reaches for the button (PERF-013), mounted on the first tap, never parsed before the page is
// interactive. OWN-052 found the widget in the RSC payload of /what-is-frequency; this is the seam
// that keeps it out. The three public layouts ((marketing), (help), discover) render THIS and never
// the widget directly; the SCAN-674 probe reads those three imports.

import { useState } from 'react'
import dynamic from 'next/dynamic'
import { usePathname } from 'next/navigation'
import { MessageCircle, X, Loader2 } from 'lucide-react'

const loadPanel = () => import('./support-chat-widget')

const SupportChatPanel = dynamic(() => loadPanel().then((m) => m.SupportChatPanel), {
  ssr: false,
  loading: () => (
    <div className="mb-3 flex h-[32rem] max-h-[calc(100dvh-6rem)] w-[22rem] max-w-[calc(100vw-2rem)] items-center justify-center rounded-card border border-border bg-surface shadow-pop">
      <Loader2 className="h-5 w-5 animate-spin text-muted" aria-hidden />
    </div>
  ),
})

/** Pages that are one form from top to bottom (LIVE-3519). On a phone the floating button sat over their fields (the
 *  Where box on Post Your Event, the look row on Launch Your Business), so it stands down there under 768px. */
const FORM_PAGES = ['/post-your-event', '/start-a-series', '/create-a-space', '/launch-your-business', '/launch-your-website', '/free-spotlight', '/email-marketing', '/join', '/walkthrough']

export function SupportChatLauncher() {
  const [open, setOpen] = useState(false)
  const path = usePathname() ?? ''
  const onForm = FORM_PAGES.some((p) => path === p || path.startsWith(`${p}/`))

  // Warm the panel chunk on INTENT, not on idle (PERF-013). The panel pulls @supabase/supabase-js
  // (about 63 KB on the wire) through its Broadcast hook. Warming it whenever the page went idle
  // downloaded that on every marketing, help and discover visit, and almost nobody opens the chat,
  // so Lighthouse measured the chunk 94 to 96% unused on every public template. A pointer arriving
  // over the button, a keyboard focus or the start of a touch is early enough that the first tap
  // usually opens without a spinner, and a visitor who never reaches for it never pays for it.
  const warm = () => void loadPanel().catch(() => {})

  return (
    // `data-visual-mask`: the visual suite paints over this box (test/e2e/surfaces.ts,
    // VISUAL_MASK_SITES). The launcher mounts only where SUPPORT_CHAT is set. That was one
    // Vercel environment and not another until 2026-09-29, so a capture encoded the
    // environment it was taken on; Preview carries it too since then (LIVE-213, ADR-1694).
    <div
      data-visual-mask="support-chat"
      className={`fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-4 z-50 print:hidden${onForm && !open ? ' max-md:hidden' : ''}`}
    >
      {open && <SupportChatPanel onClose={() => setOpen(false)} />}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        onPointerEnter={warm}
        onFocus={warm}
        onTouchStart={warm}
        aria-label={open ? 'Close contact panel' : 'Contact us'}
        className="flex h-14 w-14 items-center justify-center rounded-pill bg-primary text-on-primary shadow-pop transition-transform hover:scale-105"
      >
        {open ? <X className="h-6 w-6" /> : <MessageCircle className="h-6 w-6" />}
      </button>
    </div>
  )
}
