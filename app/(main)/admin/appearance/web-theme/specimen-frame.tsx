'use client'

import { useEffect, useRef, useState } from 'react'

// The Web Theme screen's specimen (BLD-214E): the framed New World website at its full length. The frame is same-origin, so its
// height follows its own document; nothing scrolls inside the frame and the page reads top to bottom like the handoff's screen.
export function SpecimenFrame({ src, title, phone }: { src: string; title: string; phone: boolean }) {
  const ref = useRef<HTMLIFrameElement>(null)
  const [height, setHeight] = useState(900)
  useEffect(() => {
    const frame = ref.current
    if (!frame) return
    let watch: ResizeObserver | null = null
    const fit = () => {
      const doc = frame.contentDocument
      if (doc?.documentElement) setHeight(Math.max(600, doc.documentElement.scrollHeight))
    }
    const loaded = () => {
      fit()
      watch?.disconnect()
      const doc = frame.contentDocument
      if (doc?.body && typeof ResizeObserver !== 'undefined') {
        watch = new ResizeObserver(fit)
        watch.observe(doc.body)
      }
    }
    frame.addEventListener('load', loaded)
    if (frame.contentDocument?.readyState === 'complete') loaded()
    return () => {
      frame.removeEventListener('load', loaded)
      watch?.disconnect()
    }
  }, [src])
  return (
    <iframe
      ref={ref}
      src={src}
      title={title}
      style={{ height }}
      className={phone ? 'mx-auto block w-97.5 max-w-full rounded-card border border-border bg-canvas' : 'block w-full rounded-card border border-border bg-canvas'}
    />
  )
}
