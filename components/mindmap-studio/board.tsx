'use client'

import { useMemo, useRef, useState, useEffect, type PointerEvent } from 'react'
import { Minus, Plus, Scan } from 'lucide-react'
import { branch, editIdea, layout, type Mindmap } from '@/lib/mindmap-studio/model'

const colors = ['var(--color-primary)', 'var(--rank-plum)', 'var(--rank-gold)', 'var(--rank-jade)', 'var(--rank-clay)']
const glyph = 'grid size-10 place-items-center rounded-pill border border-border bg-surface-elevated hover:border-primary'
type Drag = { id: string; x: number; y: number; pointer: number; dx: number; dy: number }
type Props = {
  doc: Mindmap
  active: string
  onFocus: (id: string) => void
  onChange: (map: Mindmap) => void
}

export function Board({ doc, active, onFocus, onChange }: Props) {
  const canvas = useRef<HTMLDivElement>(null)
  const [size, resize] = useState({ w: 800, h: 500 })
  const [camera, move] = useState<{ x: number; y: number; scale: number } | null>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const nodes = useMemo(() => layout(doc), [doc])
  useEffect(() => {
    if (!canvas.current || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width) resize({ w: entry.contentRect.width, h: entry.contentRect.height })
    })
    observer.observe(canvas.current)
    return () => observer.disconnect()
  }, [])
  const xs = nodes.map(n => n.x), ys = nodes.map(n => n.y)
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys)
  const fit = Math.min(1, (size.w - 28) / (maxX - minX + 190), (size.h - 92) / (maxY - minY + 78))
  const cam = camera ?? { x: (minX + maxX) / 2, y: (minY + maxY) / 2 + 20 / fit, scale: fit }
  const moving = drag?.id ? branch(doc, drag.id) : null
  const pts = new Map(nodes.map(n => [n.id, {
    x: n.x + (moving?.has(n.id) && drag ? drag.dx : 0),
    y: n.y + (moving?.has(n.id) && drag ? drag.dy : 0),
  }]))
  const edges = [
    ...nodes.filter(n => n.parent).map(n => ({ from: n.parent!, to: n.id, label: '', color: colors[n.color], extra: false })),
    ...doc.links.filter(l => pts.has(l.from) && pts.has(l.to)).map(l => ({ ...l, color: 'var(--color-text)', extra: true })),
  ]
  const related = new Set(edges.filter(l => [l.from, l.to].includes(active)).flatMap(l => [l.from, l.to]))
  const at = pts.get(active)
  function nudge(id: string, x: number, y: number) {
    const n = doc.ideas.find(v => v.id === id)
    if (n) onChange(editIdea(doc, id, { dx: (n.dx ?? 0) + x, dy: (n.dy ?? 0) + y }))
  }
  function start(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0 || !e.isPrimary || drag) return
    const id = (e.target as Element).closest<HTMLElement>('[data-idea]')?.dataset.idea ?? ''
    if (id) onFocus(id)
    e.currentTarget.setPointerCapture(e.pointerId)
    setDrag({ id, pointer: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 })
  }
  function tick(e: PointerEvent<HTMLDivElement>, end = false) {
    if (!drag || e.pointerId !== drag.pointer) return
    const dx = Math.round((e.clientX - drag.x) / cam.scale), dy = Math.round((e.clientY - drag.y) / cam.scale)
    if (!end) return setDrag({ ...drag, dx, dy })
    setDrag(null)
    if (Math.hypot(dx, dy) * cam.scale < 4) return
    if (drag.id) { move(cam); nudge(drag.id, dx, dy) }
    else move({ ...cam, x: cam.x - dx, y: cam.y - dy })
  }
  function zoom(delta: number) {
    move({ ...cam, scale: Math.min(2.4, Math.max(fit * .7, cam.scale * delta)) })
  }
  const tx = (-cam.x + (drag?.id === '' ? drag.dx : 0)) * cam.scale
  const ty = (-cam.y + (drag?.id === '' ? drag.dy : 0)) * cam.scale
  return (
    <div className="relative h-[clamp(24rem,57vh,46rem)] overflow-hidden rounded-card border border-border bg-canvas">
      <div ref={canvas} className="absolute inset-0 touch-none select-none overflow-hidden"
        style={{ cursor: drag ? 'grabbing' : 'grab', backgroundImage: 'radial-gradient(color-mix(in srgb, var(--color-text-muted) 21%, transparent) 1px, transparent 1px), radial-gradient(ellipse at center, var(--color-primary-bg), transparent 76%)', backgroundSize: '23px 23px, cover' }}
        onPointerDown={start} onPointerMove={e => tick(e)} onPointerUp={e => tick(e, true)} onPointerCancel={() => setDrag(null)}>
        <div className="absolute left-1/2 top-1/2 size-0 origin-top-left"
          style={{ transform: 'translate(' + tx + 'px, ' + ty + 'px) scale(' + cam.scale + ')' }}>
          <svg className="pointer-events-none absolute left-0 top-0 size-px overflow-visible" aria-hidden="true">
            {edges.map(({ from, to, color, extra, label }) => {
              const a = pts.get(from)!, b = pts.get(to)!
              const x = (a.x + b.x) / 2, bright = active === from || active === to
              return <path key={(extra ? 'link' : 'tree') + from + ':' + to}
                d={'M' + a.x + ' ' + a.y + ' C' + x + ' ' + a.y + ' ' + x + ' ' + b.y + ' ' + b.x + ' ' + b.y}
                fill="none" stroke={color} strokeWidth={bright ? 2.8 : 1.55} strokeOpacity={bright ? 1 : 0.48}
                strokeDasharray={extra ? '6 5' : undefined} vectorEffect="non-scaling-stroke"><title>{label}</title></path>
            })}
          </svg>
          {nodes.map(n => {
            const pt = pts.get(n.id)!, tone = colors[n.color] ?? 'var(--color-primary)'
            const isActive = n.id === active
            return (
              <button key={n.id} type="button" data-idea={n.id} aria-pressed={isActive}
                className="absolute flex h-16.5 w-43.5 -translate-x-1/2 -translate-y-1/2 cursor-grab items-center justify-center gap-1 rounded-[20px] border-2 bg-surface-elevated px-3 text-center text-body-sm font-semibold text-text lift-1 focus-visible:outline-2"
                style={{
                  left: pt.x, top: pt.y, zIndex: isActive ? 3 : 1,
                  borderColor: related.has(n.id) || isActive ? tone : 'var(--color-border-strong)',
                  background: n.id === 'root' || isActive ? 'color-mix(in srgb, ' + tone + ' 15%, var(--color-surface-elevated))' : undefined,
                  boxShadow: isActive ? '0 0 0 5px color-mix(in srgb, ' + tone + ' 21%, transparent)' : undefined,
                }} title={n.label} onClick={() => onFocus(n.id)}
                onKeyDown={e => {
                  const vx = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft')
                  const vy = Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp')
                  if (vx || vy) { e.preventDefault(); move(cam); onFocus(n.id); nudge(n.id, vx * 16, vy * 16) }
                }}>
                <span className="line-clamp-2 break-words [overflow-wrap:anywhere]">{n.label}</span>
                {n.folded && n.children > 0 && <span className="text-meta text-muted">+{n.children}</span>}
              </button>
            )
          })}
        </div>
      </div>
      <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-pill border border-border bg-surface-elevated p-1 lift-1">
        <button type="button" className={glyph} aria-label="Zoom out" onClick={() => zoom(.8)}><Minus size={17} /></button>
        <span className="min-w-11 text-center text-meta tabular-nums">{Math.round(cam.scale * 100)}%</span>
        <button type="button" className={glyph} aria-label="Zoom in" onClick={() => zoom(1.25)}><Plus size={17} /></button>
        <button type="button" className={glyph} aria-label="Fit map" onClick={() => move(null)}><Scan size={17} /></button>
        <button type="button" className="min-h-10 whitespace-nowrap px-3 text-body-sm text-primary" disabled={!at}
          onClick={() => at && move({ ...at, scale: 1 })}>Focus</button>
      </div>
    </div>
  )
}
