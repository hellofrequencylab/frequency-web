'use client'

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

// THE KIT OVERVIEW FRAME (BLD-214A). A real iframe viewport at a device width, drawn smaller to fit its column, the way
// the website editor's canvas does it (components/sites/editor/canvas.tsx): the page inside lays out at the frame's own
// width, so a 1280 frame keeps the site's desktop breakpoints and a 390 frame its phone ones, whatever the staff
// screen is. THEME FENCE: the site sheet only exists inside the frame. On the staff page it sits in an inert
// `<style media="not all" data-kit-overview-sheet>`; this copies it into the frame's own document and turns it on there.
//
// Two forms. With `children`, the frame mounts them through a portal (a website section). With `srcDoc`, the frame
// shows that document as it is (an email is a whole document of its own). Nothing in the frame takes a click or focus:
// it is a picture of the surface, not a way in.

const EMPTY = '<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0"></body></html>'
/** A column this narrow is a phone's: the frame switches to its phone width. */
const PHONE_COLUMN = 480
const SHEET = 'style[data-kit-overview-sheet]'

export function KitOverviewFrame({
  width, phoneWidth, title, children, srcDoc, crop, minHeight = 120,
}: {
  /** The viewport the content lays out at, in px (1280, 390, or an email's 600). */
  width: number
  /** On a column no wider than a phone, lay the content out at this width instead (390), so a phone shows the phone layout. */
  phoneWidth?: number
  title: string
  children?: ReactNode
  srcDoc?: string
  /** The tallest the drawn frame may be, in px after scaling; the rest is cut off (an email shows its top). */
  crop?: number
  minHeight?: number
}) {
  const frame = useRef<HTMLIFrameElement | null>(null)
  const box = useRef<HTMLDivElement | null>(null)
  const [mount, setMount] = useState<HTMLElement | null>(null)
  const [room, setRoom] = useState<number | null>(null)
  const [height, setHeight] = useState(minHeight)

  const attach = useCallback(() => {
    const el = frame.current
    const doc = el?.contentDocument
    if (!el || !doc?.body || !doc.head || doc.URL !== 'about:srcdoc') return
    if (srcDoc === undefined && !doc.documentElement.hasAttribute('data-kit-overview-ready')) {
      const host = window.document
      // The same root a Space website has: the app's html attributes and its stylesheets (the fonts' @font-face rules ride them).
      for (const a of Array.from(host.documentElement.attributes)) if (a.name === 'class' || a.name.startsWith('data-')) doc.documentElement.setAttribute(a.name, a.value)
      for (const node of host.head.querySelectorAll('link[rel=stylesheet],style')) doc.head.appendChild(node.cloneNode(true))
      for (const node of host.querySelectorAll(SHEET)) { const copy = node.cloneNode(true) as HTMLStyleElement; copy.removeAttribute('media'); doc.head.appendChild(copy) }
      // The theme faces are registered on the page's font scope, not on <html>: carry the variables in.
      const computed = getComputedStyle(el.closest<HTMLElement>('[data-kit-overview-fonts]') ?? host.documentElement)
      for (const key of Array.from(computed)) if (key.startsWith('--font-')) doc.documentElement.style.setProperty(key, computed.getPropertyValue(key))
      doc.documentElement.setAttribute('data-kit-overview-ready', '')
    }
    // The frame is sized to its content, so its own scrollbar would only take a strip off the picture.
    doc.documentElement.style.overflow = 'hidden'
    doc.documentElement.style.scrollbarGutter = 'auto'
    setMount(doc.body)
  }, [srcDoc])

  // The frame is in the server's markup, so its document can load before React listens for `load`: attach now as well.
  useEffect(() => {
    const el = frame.current
    if (!el) return
    el.addEventListener('load', attach)
    attach()
    return () => el.removeEventListener('load', attach)
  }, [attach])

  useEffect(() => {
    const el = box.current
    if (!el) return
    const measure = () => setRoom(el.clientWidth)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    return () => watch.disconnect()
  }, [])

  // The frame is as tall as what it holds, so no row scrolls inside itself.
  useEffect(() => {
    if (!mount) return
    const measure = () => setHeight(Math.max(minHeight, Math.ceil(mount.scrollHeight)))
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(measure)
    watch.observe(mount)
    for (const child of Array.from(mount.children)) watch.observe(child)
    return () => watch.disconnect()
  }, [mount, minHeight])

  const viewport = phoneWidth && room !== null && room <= PHONE_COLUMN ? phoneWidth : width
  const scale = room ? Math.min(1, room / viewport) : 1
  const drawn = Math.min(height * scale, crop ?? Infinity)
  return (
    <div ref={box} data-kit-overview-frame={viewport} data-scale={scale.toFixed(3)} className="w-full overflow-hidden" style={{ height: drawn }}>
      <iframe
        ref={frame}
        title={title}
        sandbox="allow-same-origin"
        srcDoc={srcDoc ?? EMPTY}
        width={viewport}
        height={height}
        tabIndex={-1}
        className="pointer-events-none block border-0"
        style={{ transform: `scale(${scale})`, transformOrigin: '0 0' }}
        onLoad={attach}
      />
      {srcDoc === undefined && mount && createPortal(children, mount)}
    </div>
  )
}
