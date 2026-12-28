'use client'
/* eslint-disable @next/next/no-img-element -- kit art and the owner's stored product photos are plain files on public/ and Supabase storage, never routed through /_next/image (PERF-012) */
// THE ALLOY COMPONENT KIT (LIVE-4490): the parts of Daniel's Claude Design system "Alloy" that a live Alloy site and Spotlight
// draw with, carried over part for part (components/src in that system) and typed here. Styles stay inline as the design wrote
// them and read only Alloy's tokens (lib/theme/alloy.ts), so every part follows the metal, corner and spacing dials.
//
// One hand throughout: a struck PLAQUE with scooped corners is a thing you press; a tooled FRAME is a picture or a panel; an
// engraved RING holds a number, an icon or a face; the LOZENGE is the stone between two things. Solid metal is kept for the
// one main action in a view. Names are in Cinzel as written, never all capitals.
//
// PRODUCTION, NOT THE EXPORT: links are real anchors, forms take an async handler and show success only when it says so, the
// newsletter and contact forms carry the `company` honeypot the public contact door expects, and every width change is a media
// query in the sheet (components/sites/alloy-css.ts), so the server's page and a phone's agree before any script runs.
import * as React from 'react'
import { useKitSection } from './kit-section'
import { Input } from '@/components/ui/field'
import { Select as SelectControl } from '@/components/ui/select'
import type { AlloyMetalId } from '@/lib/theme/alloy'

type CSS = React.CSSProperties
/** Inline styles with the frame and plaque variables the sheet reads. */
const v = (s: CSS & Record<`--${string}`, string | number | undefined>) => s as CSS

/** What a form handler returns: false or an error line keeps the form open and shows it; anything else shows the success panel. */
export type SubmitResult = void | boolean | string
const FAILED = 'That did not go through. Please try again.'
async function settle(r: SubmitResult | Promise<SubmitResult>): Promise<string | null> {
  try {
    const out = await r
    return out === false ? FAILED : typeof out === 'string' ? out : null
  } catch {
    return FAILED
  }
}
const HONEYPOT: CSS = { position: 'absolute', left: '-10000px', width: 1, height: 1, overflow: 'hidden' }
const isEmail = (s: string) => /.+@.+\..+/.test(s)

// ── Shared styles: one change here moves the whole set
const display: CSS = { fontFamily: 'var(--ca-font-display)', fontWeight: 500 }
export const name: CSS = { ...display, margin: 0, fontSize: 'var(--ca-fs-card-title)', lineHeight: 'var(--ca-lh-snug)', letterSpacing: 'var(--ca-ls-label)', color: 'var(--ca-text-heading)' }
export const label: CSS = { ...display, fontSize: 'var(--ca-fs-micro)', lineHeight: 1.3, letterSpacing: '.08em', color: 'var(--ca-text-accent)' }
export const text: CSS = { margin: 0, fontSize: 'var(--ca-fs-control)', lineHeight: 1.5, color: 'var(--ca-text-body)', textWrap: 'pretty' }
export const small: CSS = { fontSize: 'var(--ca-fs-small)', lineHeight: 1.45, color: 'var(--ca-text-muted)' }
export const cost: CSS = { fontFamily: 'var(--ca-font-body)', fontVariantNumeric: 'lining-nums', fontWeight: 500, fontSize: 'var(--ca-fs-price)', lineHeight: 'var(--ca-lh-snug)', color: 'var(--ca-text-accent)' }
const panel: CSS = { position: 'relative', background: 'var(--al-card)', borderRadius: 'var(--ca-radius-lg)', boxShadow: 'var(--ca-shadow-card)' }
const ok: CSS = { padding: '14px 16px', fontSize: 'var(--ca-fs-control)', lineHeight: 1.5, color: 'var(--ca-status-in-stock)', background: 'var(--ca-moss-700)', border: '1px solid var(--ca-status-in-stock)', borderRadius: 'var(--ca-radius-sm)' }
const iron: CSS = { background: 'var(--al-iron)', backgroundColor: 'var(--ca-forge-850)' }

// ── Plaque: the scooped ground behind a raised thing. Put it first in a positioned box and lift the words above it.
function Plaque({ edge, fill, line = 'var(--ca-copper-500)', lineOpacity = 1, q = 8, inset = 0, shadow }: { edge?: string; fill: string; line?: string; lineOpacity?: number; q?: number; inset?: number; shadow?: string }) {
  return <>
    <i aria-hidden className="al-plate" style={v({ position: 'absolute', inset: 0, '--al-pq': q + 'px', background: fill, boxShadow: shadow, pointerEvents: 'none' })} />
    {edge ? <i aria-hidden className="al-frame" style={v({ position: 'absolute', inset: 0, '--al-in': '0px', '--al-q': q + 'px', '--al-c': edge, '--al-o': 0.75, pointerEvents: 'none' })} /> : null}
    <i aria-hidden className="al-frame" style={v({ position: 'absolute', inset: 0, '--al-in': inset + 'px', '--al-q': q + 'px', '--al-c': line, '--al-o': lineOpacity, pointerEvents: 'none' })} />
  </>
}

// ── Lozenge: the faceted stone, lit from the upper left
export function Lozenge({ size = 18, style }: { size?: number; style?: CSS }) {
  return <svg aria-hidden width={(size * 10) / 18} height={size} viewBox="0 0 10 18" style={{ flex: 'none', display: 'block', ...style }}>
    <path d="M5 0L0 9H5Z" style={{ fill: 'var(--al-r-5)' }} /><path d="M5 0L10 9H5Z" style={{ fill: 'var(--al-r-3)' }} /><path d="M0 9L5 18V9Z" style={{ fill: 'var(--al-r-4)' }} /><path d="M10 9L5 18V9Z" style={{ fill: 'var(--al-r-1)' }} />
  </svg>
}

/** A stone, or a word, set into the top of a tooled frame. */
function Setting({ children }: { children?: React.ReactNode }) {
  return <span style={{ position: 'absolute', zIndex: 1, left: '50%', top: 'var(--al-in,10px)', transform: 'translate(-50%,-50%)', display: 'flex', alignItems: 'center', padding: '0 14px', background: 'var(--ca-forge-700)', whiteSpace: 'nowrap' }}>{children || <Lozenge size={18} />}</span>
}

/** The engraved circle's 48 marks, drawn once. */
const MARKS = Array.from({ length: 48 }, (_x, i) => {
  const a = (i * 2 * Math.PI) / 48, c = Math.cos(a), s = Math.sin(a), b = i % 6 ? 92 : 89.5
  return `M${(100 + c * b).toFixed(1)} ${(100 + s * b).toFixed(1)}L${(100 + c * 95).toFixed(1)} ${(100 + s * 95).toFixed(1)}`
}).join('')

// ── Ring: an engraved ring with something set in the middle
export function Ring({ size = 132, ticks = false, lit = false, glow = true, children, style }: { size?: number; ticks?: boolean; lit?: boolean; glow?: boolean; children?: React.ReactNode; style?: CSS }) {
  return <span style={{ position: 'relative', flex: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: size, height: size, borderRadius: '50%', background: glow ? `radial-gradient(closest-side,color-mix(in srgb,var(--al-glow) ${lit ? 26 : 13}%,transparent),transparent 86%)` : undefined, ...style }}>
    <svg aria-hidden viewBox="0 0 200 200" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible', opacity: lit ? 1 : 0.62, transition: 'opacity var(--ca-dur-base)' }}>
      <g fill="none" strokeWidth="1" style={{ stroke: lit ? 'var(--ca-copper-300)' : 'var(--ca-copper-500)' }}><circle cx="100" cy="100" r="99" vectorEffect="non-scaling-stroke" />{ticks ? <><circle cx="100" cy="100" r="86" vectorEffect="non-scaling-stroke" /><path d={MARKS} vectorEffect="non-scaling-stroke" /></> : null}</g>
    </svg>
    <span style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{children}</span>
  </span>
}

/** The engraved circle of seven stations. Decorative; `open` fades its middle so words can sit there. */
export function Sigil({ size = 880, opacity = 0.34, open = true, style }: { size?: number; opacity?: number; open?: boolean; style?: CSS }) {
  const fade = open ? 'radial-gradient(closest-side,transparent 52%,black 80%)' : undefined
  return <span aria-hidden style={{ flex: 'none', display: 'block', width: size, height: size, opacity, WebkitMaskImage: fade, maskImage: fade, ...style }}><i className="al-sigil" style={{ display: 'block', width: '100%', height: '100%' }} /></span>
}

// ── MetalIcon: one forged object, struck in the site's metal, from that metal's sheet (public/sites/alloy/icons/<metal>.webp)
const ICONS = ['ring', 'ouroboros', 'grimoire', 'key', 'candle', 'cauldron', 'alembic', 'flame'] as const
export type AlloyIconName = (typeof ICONS)[number]
const MetalContext = React.createContext<AlloyMetalId>('gold')
export const AlloyMetal = MetalContext.Provider
export function MetalIcon({ icon, size = 64, style }: { icon: AlloyIconName; size?: number; style?: CSS }) {
  const sheet = `url(/sites/alloy/icons/${React.useContext(MetalContext)}.webp) ${-ICONS.indexOf(icon) * size}px 0/${ICONS.length * size}px ${size}px no-repeat`
  return <i aria-hidden style={{ display: 'block', flex: 'none', width: size, height: size, background: sheet, filter: 'drop-shadow(0 2px 2px color-mix(in srgb,black 70%,transparent))', ...style }} />
}

// ── Picture: every picture in the kit. Tooled frame, soft zoom, stamped iron when empty
export function Picture({ src, alt = '', position = 'center', ratio = '1 / 1.08', lit = false, dim = false, fine = false, children, style }: { src?: string | null; alt?: string; position?: string; ratio?: string; lit?: boolean; dim?: boolean; fine?: boolean; children?: React.ReactNode; style?: CSS }) {
  return <div className="al-frame" style={v({ ...(lit ? { '--al-o': 0.95 } : {}), ...(fine ? { '--al-q': '10px', '--al-in': '7px' } : {}), aspectRatio: ratio, minWidth: 0, borderRadius: 'var(--ca-radius-md)', overflow: 'hidden', background: 'var(--ca-forge-950)', boxShadow: 'var(--ca-shadow-card)', ...style })}>
    {src ? <img src={src} alt={alt} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', objectPosition: position, display: 'block', transform: lit ? 'scale(1.035)' : 'none', filter: dim ? 'saturate(.6) brightness(.7)' : 'none' }} />
      : <div style={{ ...iron, position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Sigil open={false} size={96} opacity={0.28} /></div>}
    {children ? <div style={{ position: 'absolute', zIndex: 2, top: 22, right: 22 }}>{children}</div> : null}
  </div>
}

// ── TextLink
export function TextLink({ children, href, onClick, style }: { children: React.ReactNode; href?: string; onClick?: () => void; style?: CSS }) {
  const [hover, setHover] = React.useState(false)
  const look: CSS = { fontFamily: 'var(--ca-font-body)', fontSize: 'var(--ca-fs-control)', color: hover ? 'var(--ca-copper-200)' : 'var(--ca-text-accent)', textDecoration: 'underline', textDecorationColor: hover ? 'var(--ca-copper-300)' : 'var(--ca-copper-600)', textDecorationThickness: '1px', textUnderlineOffset: 6, transition: 'color var(--ca-dur-fast),text-decoration-color var(--ca-dur-fast)', ...style }
  const ev = { onMouseEnter: () => setHover(true), onMouseLeave: () => setHover(false) }
  return href ? <a href={href} onClick={onClick} {...ev} style={look}>{children}</a> : <button type="button" onClick={onClick} {...ev} style={{ padding: 0, background: 'none', border: 0, cursor: 'pointer', ...look }}>{children}</button>
}

// ── Button: metal is the one main action in a view; quiet is everything repeated or secondary
export interface ButtonProps { children: React.ReactNode; variant?: 'metal' | 'quiet'; size?: 'sm' | 'md' | 'lg'; block?: boolean; disabled?: boolean; type?: 'button' | 'submit'; href?: string; external?: boolean; onClick?: () => void; style?: CSS }
export function Button({ children, variant = 'metal', size = 'md', block = false, disabled = false, type = 'button', href, external = false, onClick, style }: ButtonProps) {
  const [hover, setHover] = React.useState(false), [press, setPress] = React.useState(false), [focus, setFocus] = React.useState(false)
  const quiet = variant === 'quiet' && !disabled, plate = !quiet && !disabled, q = size === 'lg' ? 10 : size === 'sm' ? 7 : 8
  const Tag = (href && !disabled ? 'a' : 'button') as 'button'
  const link = href && !disabled ? { href, ...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {}) } : { type, disabled }
  return <Tag {...(link as React.ButtonHTMLAttributes<HTMLButtonElement>)} onClick={onClick}
    onMouseEnter={() => setHover(true)} onMouseLeave={() => { setHover(false); setPress(false) }} onMouseDown={() => setPress(true)} onMouseUp={() => setPress(false)}
    onFocus={(e) => setFocus((e.target as HTMLElement).matches(':focus-visible'))} onBlur={() => setFocus(false)}
    style={{
      ...display, position: 'relative', display: block ? 'flex' : 'inline-flex', flexShrink: 0, maxWidth: '100%', width: block ? '100%' : undefined, alignItems: 'center', justifyContent: 'center', gap: 14, textAlign: 'center', textDecoration: 'none',
      padding: size === 'lg' ? '16px clamp(22px,4vw,40px)' : size === 'sm' ? '6px 18px' : '12px 28px', minHeight: size === 'sm' ? 44 : size === 'lg' ? 60 : 52,
      fontSize: size === 'lg' ? 'calc(var(--ca-fs-button) * 1.16)' : size === 'sm' ? 'calc(var(--ca-fs-button) * .94)' : 'var(--ca-fs-button)', lineHeight: 1.1, letterSpacing: '.045em',
      color: plate ? 'var(--ca-text-on-copper)' : quiet ? (hover ? 'var(--ca-copper-200)' : 'var(--ca-text-accent)') : 'var(--ca-text-disabled)', background: 'none', border: 0,
      filter: plate ? (press ? 'drop-shadow(0 1px 1px color-mix(in srgb,black 80%,transparent))' : 'drop-shadow(0 3px 5px color-mix(in srgb,black 60%,transparent))' + (hover ? ' drop-shadow(0 0 14px color-mix(in srgb,var(--al-glow) 35%,transparent))' : '')) : 'none', transform: press ? 'translateY(1px)' : 'none',
      outline: focus ? '2px solid var(--ca-copper-200)' : 'none', outlineOffset: 3, cursor: disabled ? 'not-allowed' : 'pointer', transition: 'color var(--ca-dur-base),filter var(--ca-dur-base),transform var(--ca-dur-fast) var(--ca-ease-forge)', ...style,
    }}>
    {plate ? <Plaque q={q} inset={4} edge="var(--ca-copper-300)" fill={hover ? 'var(--ca-grad-copper-hover)' : 'var(--ca-grad-copper)'} shadow={press ? 'inset 0 2px 4px var(--al-plate-lo)' : 'inset 0 1px 0 var(--al-plate-hi),inset 0 -2px 0 var(--al-plate-lo)'} line="var(--ca-text-on-copper)" lineOpacity={0.34} />
      : quiet ? <Plaque q={q} fill={hover ? 'color-mix(in srgb,var(--ca-copper-400) 14%,transparent)' : 'color-mix(in srgb,var(--ca-copper-400) 4%,transparent)'} line={hover ? 'var(--ca-copper-300)' : 'var(--ca-copper-500)'} lineOpacity={hover ? 1 : 0.8} />
        : <Plaque q={q} fill="var(--ca-grad-steel)" line="var(--ca-steel-500)" lineOpacity={0.7} />}
    <span style={{ position: 'relative' }}>{children}</span>
  </Tag>
}

// ── StockBadge
type Stock = 'limited' | 'inStock' | 'soldOut'
const STOCK: Record<Stock, [string, string]> = { limited: ['var(--ca-copper-200)', 'var(--ca-copper-400)'], inStock: ['var(--ca-status-in-stock)', 'var(--ca-status-in-stock)'], soldOut: ['var(--ca-cream-300)', 'var(--ca-steel-400)'] }
export function StockBadge({ children, tone = 'limited', style }: { children: React.ReactNode; tone?: Stock; style?: CSS }) {
  return <span style={{ ...label, position: 'relative', display: 'inline-block', padding: '7px 15px', letterSpacing: '.06em', lineHeight: 1.2, color: STOCK[tone][0], ...style }}><Plaque q={6} fill="color-mix(in srgb,var(--ca-forge-950) 86%,transparent)" line={STOCK[tone][1]} lineOpacity={0.75} /><span style={{ position: 'relative' }}>{children}</span></span>
}

/** A small scooped plaque you pick from a set: etched, then lit when chosen. */
export function Chip({ on, children, onClick }: { on: boolean; children: React.ReactNode; onClick: () => void }) {
  return <button type="button" className="al-frame al-chip" aria-pressed={on} onClick={onClick} style={v({ ...display, position: 'relative', minHeight: 44, padding: '0 14px', fontSize: 'var(--ca-fs-tab)', letterSpacing: '.03em', color: on ? 'var(--ca-copper-200)' : 'var(--ca-text-body)', background: 'none', border: 0, borderRadius: 0, cursor: 'pointer', '--al-chip': on ? 'color-mix(in srgb,var(--ca-copper-400) 24%,transparent)' : 'none', '--al-in': '0px', '--al-q': '6px', '--al-c': on ? 'var(--ca-copper-300)' : 'var(--ca-copper-500)', '--al-o': on ? 1 : 0.62 })}>{children}</button>
}

// ── Accordion
export function Accordion({ items, style }: { items: { title: string; body: React.ReactNode }[]; style?: CSS }) {
  const [open, setOpen] = React.useState(0)
  const [hover, setHover] = React.useState(-1)
  const id = React.useId()
  const bar: CSS = { position: 'absolute', background: 'var(--ca-copper-400)', transition: 'transform var(--ca-dur-base) var(--ca-ease-forge)' }
  return <div style={{ borderTop: '1px solid var(--ca-border-subtle)', ...style }}>{items.map((it, i) => {
    const on = open === i
    return <div key={it.title + i} style={{ borderBottom: '1px solid var(--ca-border-subtle)' }}>
      <button type="button" aria-expanded={on} aria-controls={`${id}-${i}`} onClick={() => setOpen(on ? -1 : i)} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(-1)} style={{ ...name, display: 'flex', width: '100%', alignItems: 'center', justifyContent: 'space-between', gap: 20, padding: '16px 0', minHeight: 66, background: 'none', border: 0, cursor: 'pointer', textAlign: 'left', color: on || hover === i ? 'var(--ca-text-accent)' : 'var(--ca-text-heading)', transition: 'color var(--ca-dur-fast)' }}>
        <span>{it.title}</span>
        <Ring size={34} lit={on || hover === i} glow={on}><span aria-hidden style={{ position: 'relative', width: 13, height: 13 }}><i style={{ ...bar, left: 0, right: 0, top: 6, height: 1 }} /><i style={{ ...bar, top: 0, bottom: 0, left: 6, width: 1, transform: on ? 'scaleY(0)' : 'none' }} /></span></Ring>
      </button>
      <div id={`${id}-${i}`} style={{ display: 'grid', gridTemplateRows: on ? '1fr' : '0fr', visibility: on ? 'visible' : 'hidden', transition: 'grid-template-rows var(--ca-dur-base) var(--ca-ease-forge),visibility var(--ca-dur-base)' }}><div style={{ overflow: 'hidden' }}><div style={{ ...text, padding: '0 54px 24px 0', maxWidth: '62ch' }}>{it.body}</div></div></div>
    </div>
  })}</div>
}

// ── EmptyState: a calm line where rows will go
export function EmptyState({ children, action, style }: { children: React.ReactNode; action?: React.ReactNode; style?: CSS }) {
  return <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 16, padding: '34px 24px', background: 'radial-gradient(closest-side,color-mix(in srgb,var(--al-glow) 10%,transparent),transparent)', ...style }}><Ring size={48}><Lozenge size={20} /></Ring><span style={{ ...text, maxWidth: '44ch', color: 'var(--ca-cream-300)' }}>{children}</span>{action}</div>
}

// ── Forms
const well = (focus: boolean, error?: string): CSS => ({ width: '100%', minHeight: 52, padding: '12px 14px', fontFamily: 'var(--ca-font-body)', fontSize: 'var(--ca-fs-body)', lineHeight: 1.3, color: 'var(--ca-text-heading)', background: 'var(--ca-surface-inset)', border: '1px solid ' + (error ? 'var(--ca-status-error)' : focus ? 'var(--ca-border-strong)' : 'var(--ca-border-input)'), borderRadius: 'var(--ca-radius-sm)', boxShadow: focus ? 'var(--ca-shadow-focus)' : 'var(--ca-shadow-inset)', outline: 'none', transition: 'border var(--ca-dur-fast),box-shadow var(--ca-dur-fast)' })
function Field({ label: words, 'aria-label': aria, hint, error, multiline = false, type = 'text', value, onChange, placeholder, required = false, style }: { label?: string; 'aria-label'?: string; hint?: string; error?: string; multiline?: boolean; type?: string; value: string; onChange: (s: string) => void; placeholder?: string; required?: boolean; style?: CSS }) {
  const [focus, setFocus] = React.useState(false)
  const id = React.useId()
  const Tag = (multiline ? 'textarea' : 'input') as 'input'
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0, ...style }}>
    {words ? <label htmlFor={id} style={{ ...label, color: 'var(--ca-cream-300)' }}>{words}{required ? <span style={{ color: 'var(--ca-text-accent)' }}> *</span> : null}</label> : null}
    <Tag id={id} aria-label={aria} aria-describedby={error || hint ? `${id}-d` : undefined} type={multiline ? undefined : type} {...(multiline ? { rows: 4 } : {})} value={value} placeholder={placeholder} required={required} aria-invalid={!!error} onChange={(e) => onChange(e.target.value)} onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} style={{ ...well(focus, error), resize: multiline ? 'vertical' : undefined }} />
    {error || hint ? <span id={`${id}-d`} style={{ ...small, color: error ? 'var(--ca-status-error)' : 'var(--ca-text-muted)' }}>{error || hint}</span> : null}
  </div>
}

export function Select({ label: words, options, value, onChange, style }: { label: string; options: string[]; value: string; onChange: (s: string) => void; style?: CSS }) {
  const [focus, setFocus] = React.useState(false)
  return <div style={{ minWidth: 0, ...style }}><SelectControl aria-label={words} value={value} onChange={(e) => onChange(e.target.value)} onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} style={{ ...well(focus), paddingRight: 44, appearance: 'none', WebkitAppearance: 'none', cursor: 'pointer' }}>{options.map((o) => <option key={o} value={o}>{o}</option>)}</SelectControl></div>
}

function Checkbox({ children, checked, onChange }: { children: React.ReactNode; checked: boolean; onChange: (b: boolean) => void }) {
  const [focus, setFocus] = React.useState(false)
  return <label style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 44, cursor: 'pointer', fontSize: 'var(--ca-fs-control)', lineHeight: 1.25, color: 'var(--ca-text-body)' }}>
    <span style={{ position: 'relative', flex: 'none', width: 24, height: 24, borderRadius: 'var(--ca-radius-xs)', border: '1px solid ' + (checked ? 'var(--ca-copper-400)' : focus ? 'var(--ca-border-strong)' : 'var(--ca-border-input)'), background: checked ? 'color-mix(in srgb,var(--ca-copper-400) 16%,transparent)' : 'var(--ca-surface-inset)', boxShadow: focus ? 'var(--ca-shadow-focus)' : checked ? 'none' : 'var(--ca-shadow-inset)' }}>
      <Input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} onFocus={(e) => setFocus((e.target as HTMLElement).matches(':focus-visible'))} onBlur={() => setFocus(false)} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', minHeight: 0, padding: 0, margin: 0, opacity: 0, cursor: 'inherit' }} />
      {checked ? <span aria-hidden style={{ position: 'absolute', left: 8, top: 3, width: 5, height: 11, borderRight: '2px solid var(--ca-copper-300)', borderBottom: '2px solid var(--ca-copper-300)', transform: 'rotate(45deg)' }} /> : null}
    </span>
    <span>{children}</span>
  </label>
}

export function Quantity({ value, max, onChange }: { value: number; max: number; onChange: (n: number) => void }) {
  const step = (d: number, sign: string, words: string) => {
    const off = d < 0 ? value <= 1 : value >= max
    return <button type="button" aria-label={words} disabled={off} onClick={() => onChange(Math.max(1, Math.min(max, value + d)))} style={{ width: 48, height: 50, padding: 0, fontFamily: 'var(--ca-font-body)', fontSize: 'var(--ca-fs-tab)', color: off ? 'var(--ca-steel-500)' : 'var(--ca-text-accent)', background: 'none', border: 0, outlineOffset: -3, cursor: off ? 'default' : 'pointer' }}>{sign}</button>
  }
  return <div role="group" aria-label="Quantity" style={{ display: 'inline-flex', alignItems: 'center', background: 'var(--ca-surface-inset)', boxShadow: 'var(--ca-shadow-inset)', border: '1px solid var(--ca-border-input)', borderRadius: 'var(--ca-radius-sm)' }}>{step(-1, '−', 'One fewer')}<span aria-live="polite" style={{ minWidth: 34, textAlign: 'center', fontVariantNumeric: 'lining-nums', fontSize: 'var(--ca-fs-body)', color: 'var(--ca-text-heading)' }}>{value}</span>{step(1, '+', 'One more')}</div>
}

function Trap({ value, onChange }: { value: string; onChange: (s: string) => void }) {
  return <label aria-hidden="true" style={HONEYPOT}>Company<Input tabIndex={-1} autoComplete="off" name="company" value={value} onChange={(e) => onChange(e.target.value)} /></label>
}

export function NewsletterSignup({ title, blurb, cta = 'Sign Me Up', success = 'You are on the list. You hear first.', center = false, onSubmit, style }: { title?: string; blurb?: string; cta?: string; success?: string; center?: boolean; onSubmit: (email: string, company: string) => SubmitResult | Promise<SubmitResult>; style?: CSS }) {
  const [email, setEmail] = React.useState(''), [company, setCompany] = React.useState('')
  const [done, setDone] = React.useState(false), [err, setErr] = React.useState(''), [busy, setBusy] = React.useState(false)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (busy) return
    if (!isEmail(email)) { setErr('Enter a valid email'); return }
    setErr(''); setBusy(true)
    const bad = await settle(onSubmit(email, company))
    setBusy(false)
    if (bad) setErr(bad)
    else setDone(true)
  }
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0, textAlign: center ? 'center' : 'left', ...style }}>
    {title ? <h3 style={{ ...name, fontSize: center ? 'clamp(26px,3vw,34px)' : 'var(--ca-fs-card-title)' }}>{title}</h3> : null}
    {blurb ? <p style={text}>{blurb}</p> : null}
    {done ? <div role="status" style={{ ...ok, marginTop: 6 }}>{success}</div>
      : <form noValidate onSubmit={submit} style={{ position: 'relative', display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: 10, margin: '6px 0 0', textAlign: 'left' }}>
        <Field type="email" aria-label="Email" placeholder="you@email.com" value={email} onChange={setEmail} error={err} style={{ flex: '99 1 200px' }} />
        <Trap value={company} onChange={setCompany} />
        <Button type="submit" variant="quiet" disabled={busy} style={{ flex: '1 0 auto', padding: '12px 22px' }}>{cta}</Button>
      </form>}
  </div>
}

export interface ContactValues { name: string; email: string; message: string; optIn: boolean; company: string }
export function ContactForm({ cta = 'Send Message', success, optIn, messageHint, onSubmit, style }: { cta?: string; success: string; optIn?: string; messageHint?: string; onSubmit: (v: ContactValues) => SubmitResult | Promise<SubmitResult>; style?: CSS }) {
  const [val, setVal] = React.useState<ContactValues>({ name: '', email: '', message: '', optIn: false, company: '' })
  const [err, setErr] = React.useState(''), [busy, setBusy] = React.useState(false), [sent, setSent] = React.useState(false)
  const set = (k: keyof ContactValues) => (x: string | boolean) => setVal((o) => ({ ...o, [k]: x }))
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (busy) return
    if (!isEmail(val.email)) { setErr('Enter a valid email'); return }
    setErr(''); setBusy(true)
    const bad = await settle(onSubmit(val))
    setBusy(false)
    if (bad) setErr(bad)
    else setSent(true)
  }
  return <form noValidate onSubmit={submit} className="al-frame" style={v({ ...panel, '--al-o': 0.45, '--al-in': '13px', display: 'flex', flexDirection: 'column', gap: 18, margin: 0, padding: 'clamp(36px,5vw,46px) clamp(30px,5.4vw,44px) clamp(32px,4.4vw,44px)', minWidth: 0, ...style })}>
    <Setting />
    {sent ? <div role="status" style={ok}>{success}</div> : <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,180px),1fr))', gap: 16 }}><Field label="Name" required value={val.name} onChange={set('name')} /><Field label="Email" type="email" required value={val.email} onChange={set('email')} error={err} /></div>
      <Field label="Message" multiline value={val.message} onChange={set('message')} hint={messageHint} />
      <Trap value={val.company} onChange={set('company')} />
      {optIn ? <Checkbox checked={val.optIn} onChange={set('optIn')}>{optIn}</Checkbox> : null}
      <Button block type="submit" disabled={busy}>{cta}</Button>
    </>}
  </form>
}

// ── Hero: the opening of a page. Full bleed over a picture, or a short iron head for an inside page
export function Hero({ title, lede, image, children }: { title: React.ReactNode; lede?: React.ReactNode; image: string; children?: React.ReactNode }) {
  const kit = useKitSection('hero')
  return <section {...kit} style={{ position: 'relative', overflow: 'hidden', display: 'flex', alignItems: 'center', minHeight: 'min(82vh,760px)', padding: 'clamp(64px,10vw,112px) var(--ca-page-inset) clamp(56px,9vw,96px)', background: 'var(--ca-forge-950)' }}>
    <div aria-hidden style={{ position: 'absolute', inset: 0, backgroundImage: `url(${image})`, backgroundSize: 'cover', backgroundPosition: 'center' }} />
    <div aria-hidden style={{ position: 'absolute', inset: 0, background: 'var(--ca-grad-hero-scrim)' }} />
    <div data-el-root style={{ position: 'relative', width: '100%' }}>
      <h1 data-el="title" className="al-title al-foil" style={{ margin: 0, maxWidth: '15ch', fontSize: 'clamp(42px,7vw,calc(var(--ca-fs-hero) * 1.1))', overflowWrap: 'break-word' }}>{title}</h1>
      {lede ? <p data-el="lede" style={{ ...text, marginTop: 20, maxWidth: '36ch', fontWeight: 300, fontSize: 'clamp(20px,2.4vw,var(--ca-fs-lede))', lineHeight: 1.42, textShadow: 'var(--ca-text-shadow-forged)' }}>{lede}</p> : null}
      {children ? <div data-el="actions" style={{ marginTop: 'var(--ca-space-6)', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '16px 28px' }}>{children}</div> : null}
    </div>
  </section>
}
export function PageHead({ title, lede, children }: { title: React.ReactNode; lede?: React.ReactNode; children?: React.ReactNode }) {
  const kit = useKitSection('head')
  return <section {...kit} style={{ ...iron, position: 'relative', overflow: 'hidden', padding: 'clamp(44px,6vw,76px) var(--ca-page-inset)', borderBottom: '1px solid var(--ca-border-subtle)' }}>
    <Sigil open={false} size={520} opacity={0.2} style={{ position: 'absolute', right: -70, top: '50%', marginTop: -260 }} />
    <div data-el-root style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 14 }}>
      <h1 data-el="title" className="al-title al-foil" style={{ margin: 0, fontSize: 'clamp(38px,5vw,62px)', overflowWrap: 'break-word' }}>{title}</h1>
      {lede ? <p data-el="lede" style={{ ...text, maxWidth: '44ch', fontWeight: 300, fontSize: 'clamp(19px,2.2vw,var(--ca-fs-lede))', lineHeight: 1.42 }}>{lede}</p> : null}
      {children}
    </div>
  </section>
}

// ── Section
const GROUND: Record<'plain' | 'raised' | 'iron', CSS | undefined> = { plain: undefined, raised: { background: 'var(--al-band)' }, iron }
export type Tone = keyof typeof GROUND
export function Section({ id, title, lede, aside, center = false, tone = 'plain', children, style }: { id?: string; title?: React.ReactNode; lede?: React.ReactNode; aside?: React.ReactNode; center?: boolean; tone?: Tone; children?: React.ReactNode; style?: CSS }) {
  const kit = useKitSection(id, title, lede)
  return <section id={id} {...kit} data-el-root={kit['data-theme-section'] ? '' : undefined} style={{ position: 'relative', scrollMarginTop: 24, padding: 'var(--ca-sp-section) var(--ca-page-inset)', ...GROUND[tone], ...style }}>
    {title || aside ? <div data-el="heading" style={{ display: 'flex', flexWrap: 'wrap', flexDirection: center ? 'column' : 'row', alignItems: center ? 'center' : 'flex-end', justifyContent: 'space-between', textAlign: center ? 'center' : 'left', gap: '12px 24px', marginBottom: center ? 'var(--ca-space-7)' : 'var(--ca-space-6)' }}>
      <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 12, alignItems: center ? 'center' : 'flex-start' }}>
        {title ? <h2 className="al-title" style={{ margin: 0, fontSize: 'clamp(34px,4.6vw,52px)', color: 'var(--ca-text-heading)' }}>{title}</h2> : null}
        {lede ? <p style={{ ...text, maxWidth: center ? '46ch' : '38ch', fontWeight: 300, fontSize: 'clamp(19px,2vw,22px)', lineHeight: 1.45 }}>{lede}</p> : null}
      </div>
      {aside}
    </div> : null}
    {children}
  </section>
}

// ── Closer: the last call, inside the engraved circle
export function Closer({ line, primary, primaryHref, secondary, secondaryHref }: { line: React.ReactNode; primary: string; primaryHref: string; secondary?: string; secondaryHref?: string }) {
  const kit = useKitSection('closer')
  return <section {...kit} style={{ position: 'relative', overflow: 'hidden', padding: 'clamp(80px,12vw,160px) var(--ca-page-inset)', background: 'var(--ca-forge-950)', textAlign: 'center' }}>
    <div aria-hidden style={{ position: 'absolute', inset: 0, background: 'var(--ca-grad-ember-glow)' }} />
    <div aria-hidden style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Sigil /></div>
    <div data-el-root style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 'var(--ca-space-6)' }}>
      <h2 data-el="line" className="al-title al-foil" style={{ margin: 0, maxWidth: '18ch', fontSize: 'clamp(36px,5.4vw,64px)' }}>{line}</h2>
      <div data-el="actions" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 20 }}><Button size="lg" href={primaryHref}>{primary}</Button>{secondary && secondaryHref ? <TextLink href={secondaryHref}>{secondary}</TextLink> : null}</div>
    </div>
  </section>
}

/** The business's own logo, or its name set in the title face. */
function Wordmark({ brand, logo, size }: { brand: string; logo?: string | null; size: string }) {
  return <span style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>{logo ? <img src={logo} alt="" style={{ height: 40, maxWidth: 120, objectFit: 'contain', display: 'block' }} /> : null}<span className="al-title al-foil" style={{ fontSize: size, paddingBottom: '.06em', overflowWrap: 'anywhere' }}>{brand}</span></span>
}

// ── SiteHeader: an iron bar, or a struck plaque that floats. Collapses by media query, so the server and a phone agree
export interface SiteHeaderProps { brand: string; logo?: string | null; links: string[]; active: string; hrefFor: (l: string) => string; homeHref: string; cta?: { label: string; href: string; external?: boolean } | null; cartCount: number; onCart: () => void; variant?: 'bar' | 'pill' }
const COLLAPSE = 920
export function SiteHeader({ brand, logo, links, active, hrefFor, homeHref, cta, cartCount, onCart, variant = 'bar' }: SiteHeaderProps) {
  const [hover, setHover] = React.useState<string | null>(null), [open, setOpen] = React.useState(false)
  const scope = React.useId().replace(/[^a-zA-Z0-9]/g, '')
  const pill = variant === 'pill', padX = pill ? 'clamp(18px,3vw,28px)' : 'var(--ca-page-inset)'
  const item: CSS = { ...display, position: 'relative', whiteSpace: 'nowrap', letterSpacing: 'var(--ca-ls-label)', fontSize: 'var(--ca-fs-nav)', lineHeight: 1.4, textDecoration: 'none', transition: 'color var(--ca-dur-fast)', background: 'none', border: 0, padding: '0 0 3px', cursor: 'pointer' }
  const ink = (k: string) => (k === active || k === hover ? 'var(--ca-text-accent)' : 'var(--ca-text-body)')
  const hov = (k: string) => ({ onMouseEnter: () => setHover(k), onMouseLeave: () => setHover(null) })
  const cart = <button type="button" onClick={onCart} {...hov('cart')} style={{ ...item, minHeight: 44, color: ink('cart') }}><span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>Cart{cartCount ? <Ring size={25} lit><span style={{ fontFamily: 'var(--ca-font-body)', fontVariantNumeric: 'lining-nums', fontSize: 'var(--ca-fs-micro)', lineHeight: 1, color: 'var(--ca-copper-200)' }}>{cartCount}</span></Ring> : null}</span></button>
  return <header data-al-hdr={scope} style={pill ? { position: 'relative', zIndex: 2, margin: '16px var(--ca-page-inset) 0', filter: 'drop-shadow(0 10px 22px color-mix(in srgb,black 60%,transparent))' } : { ...iron, position: 'relative', zIndex: 2, borderBottom: '1px solid var(--ca-border-subtle)', boxShadow: 'var(--ca-shadow-header-rule)' }}>
    <style>{`@media(max-width:${COLLAPSE}px){[data-al-hdr="${scope}"] .al-wide{display:none!important}}@media(min-width:${COLLAPSE + 1}px){[data-al-hdr="${scope}"] .al-narrow{display:none!important}}`}</style>
    {pill ? <Plaque q={14} fill="var(--al-iron),var(--ca-forge-850)" inset={5} line="var(--ca-copper-500)" lineOpacity={0.8} /> : null}
    <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px 24px', padding: `clamp(12px,1.6vw,18px) ${padX}` }}>
      <a href={homeHref} style={{ textDecoration: 'none', minWidth: 0 }}><Wordmark brand={brand} logo={logo} size="clamp(19px,2.2vw,25px)" /></a>
      <div className="al-narrow" style={{ display: 'flex', alignItems: 'center', gap: 22 }}>{cart}<button type="button" aria-expanded={open} onClick={() => setOpen(!open)} style={{ ...item, minHeight: 44, color: open ? 'var(--ca-text-accent)' : 'var(--ca-text-body)' }}>{open ? 'Close' : 'Menu'}</button></div>
      <nav aria-label="Main" className="al-wide" style={{ display: 'flex', alignItems: 'center', gap: '8px clamp(18px,2.6vw,34px)' }}>
        {links.map((l) => <a key={l} href={hrefFor(l)} aria-current={l === active ? 'page' : undefined} {...hov(l)} style={{ ...item, color: ink(l) }}>{l}{l === active ? <Lozenge size={11} style={{ position: 'absolute', left: '50%', bottom: -9, marginLeft: -3 }} /> : null}</a>)}
        {cart}
        {cta ? <Button size="sm" variant="quiet" href={cta.href} external={cta.external}>{cta.label}</Button> : null}
      </nav>
    </div>
    {open ? <nav aria-label="Main" className="al-narrow" style={{ position: 'relative', display: 'flex', flexDirection: 'column', padding: `0 ${padX} 16px` }}>
      {links.map((l) => <a key={l} href={hrefFor(l)} aria-current={l === active ? 'page' : undefined} style={{ ...item, display: 'flex', alignItems: 'center', minHeight: 52, padding: 0, fontSize: 'var(--ca-fs-card-title)', color: l === active ? 'var(--ca-text-accent)' : 'var(--ca-text-body)', borderTop: '1px solid var(--ca-border-subtle)' }}>{l}</a>)}
      {cta ? <Button block variant="quiet" href={cta.href} external={cta.external} style={{ marginTop: 8 }}>{cta.label}</Button> : null}
    </nav> : null}
  </header>
}

// ── SiteFooter
export function SiteFooter({ brand, logo, tagline, links, hrefFor, note, variant = 'full', children }: { brand: string; logo?: string | null; tagline?: string; links: string[]; hrefFor: (l: string) => string; note: string; variant?: 'full' | 'minimal'; children?: React.ReactNode }) {
  const [hover, setHover] = React.useState<string | null>(null)
  const base: CSS = { ...iron, borderTop: '1px solid var(--ca-border-subtle)' }
  if (variant === 'minimal') return <footer style={{ ...base, display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '12px 32px', padding: 'var(--ca-space-5) var(--ca-page-inset)' }}><Wordmark brand={brand} logo={logo} size="21px" /><span style={small}>{note}</span></footer>
  return <footer style={{ ...base, padding: 'var(--ca-space-8) var(--ca-page-inset) var(--ca-space-5)' }}>
    <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 'var(--ca-space-7)', alignItems: 'flex-start' }}>
      <div style={{ flex: '1 1 220px', maxWidth: 300, display: 'flex', flexDirection: 'column', gap: 16 }}><Wordmark brand={brand} logo={logo} size="25px" />{tagline ? <p style={{ ...text, maxWidth: '28ch' }}>{tagline}</p> : null}</div>
      <nav aria-label="Pages" style={{ flex: '0 1 auto', minWidth: 120, display: 'flex', flexDirection: 'column' }}><div style={{ ...label, marginBottom: 8 }}>Pages</div>{links.map((l) => <a key={l} href={hrefFor(l)} onMouseEnter={() => setHover(l)} onMouseLeave={() => setHover(null)} style={{ display: 'flex', alignItems: 'center', minHeight: 36, fontSize: 'var(--ca-fs-control)', textDecoration: 'none', color: hover === l ? 'var(--ca-copper-200)' : 'var(--ca-text-body)', transition: 'color var(--ca-dur-fast)' }}>{l}</a>)}</nav>
      {children ? <div style={{ flex: '1 1 270px', maxWidth: 340, minWidth: 0 }}>{children}</div> : null}
    </div>
    <div style={{ ...small, marginTop: 'var(--ca-space-7)', paddingTop: 'var(--ca-space-4)', borderTop: '1px solid var(--ca-border-subtle)' }}>{note}</div>
  </footer>
}

// ── ProductCard: a framed picture, a name, a price. The frame is the card; there is no box
export function ProductCard({ category, image, title, description, price, badge, status, cta, href }: { category?: string; image?: string; title: string; description: string; price: string; badge?: string | null; status: Stock; cta: string; href: string }) {
  const [hover, setHover] = React.useState(false)
  const sold = status === 'soldOut'
  return <article onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
    <a href={href} aria-hidden tabIndex={-1} style={{ display: 'block', color: 'inherit', textDecoration: 'none' }}><Picture src={image} lit={hover} dim={sold}>{badge ? <StockBadge tone={status}>{badge}</StockBadge> : null}</Picture></a>
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, paddingTop: 18 }}>
      {category ? <div style={{ ...label, marginBottom: 4 }}>{category}</div> : null}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', gap: '0 16px' }}><h3 style={{ ...name, minWidth: 0 }}><a href={href} style={{ textDecoration: 'none', color: hover ? 'var(--ca-text-accent)' : 'var(--ca-text-heading)', transition: 'color var(--ca-dur-fast)' }}>{title}</a></h3><span style={{ ...cost, color: sold ? 'var(--ca-text-muted)' : 'var(--ca-text-accent)' }}>{price}</span></div>
      <p style={{ ...text, margin: '4px 0 16px', lineHeight: 1.4, flex: 1, display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: 3, overflow: 'hidden' }}>{description}</p>
      <div><Button size="sm" variant="quiet" href={href}>{cta}</Button></div>
    </div>
  </article>
}

export function ProductGallery({ images, alt, dimmed = false, children }: { images: string[]; alt: string; dimmed?: boolean; children?: React.ReactNode }) {
  const [at, setAt] = React.useState(0)
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--ca-space-3)', minWidth: 0 }}>
    <Picture src={images[Math.min(at, images.length - 1)]} alt={alt} dim={dimmed}>{children}</Picture>
    {images.length > 1 ? <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--ca-space-3)' }}>{images.map((src, k) => <button key={src + k} type="button" className="al-frame" aria-label={'Photo ' + (k + 1)} aria-pressed={k === at} onClick={() => setAt(k)} style={v({ width: 88, height: 88, padding: 0, overflow: 'hidden', background: 'var(--ca-forge-950)', borderRadius: 'var(--ca-radius-sm)', border: 0, '--al-in': '5px', '--al-q': '8px', '--al-o': k === at ? 1 : 0, opacity: k === at ? 1 : 0.55, cursor: 'pointer', transition: 'opacity var(--ca-dur-fast)' })}><img src={src} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} /></button>)}</div> : null}
  </div>
}

// ── The list of pieces being claimed
export interface CartLine { image: string; name: string; meta: string; price: string; qty: number }
export function CartLineItem({ line, onQty, onRemove }: { line: CartLine; onQty: (n: number) => void; onRemove: () => void }) {
  return <div style={{ display: 'flex', gap: 'var(--ca-space-4)', padding: '20px 0', borderBottom: '1px solid var(--ca-border-subtle)' }}>
    <Picture src={line.image || null} fine style={{ flex: 'none', width: 92, alignSelf: 'flex-start' }} />
    <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 }}><div style={{ ...name, fontSize: 'var(--ca-fs-body)' }}>{line.name}</div><div style={{ ...cost, whiteSpace: 'nowrap' }}>{line.price}</div></div>
      <div style={small}>{line.meta}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 'auto' }}><Quantity value={line.qty} max={99} onChange={onQty} /><TextLink onClick={onRemove} style={{ minHeight: 44 }}>Remove</TextLink></div>
    </div>
  </div>
}

export function CartDrawer({ open, onClose, title, items, subtotal, emptyText, onCheckout, onQty, onRemove }: { open: boolean; onClose: () => void; title: string; items: CartLine[]; subtotal: string; emptyText: string; onCheckout: () => void; onQty: (i: number, n: number) => void; onRemove: (i: number) => void }) {
  const box = React.useRef<HTMLElement>(null)
  // Opening moves focus into the drawer, Tab stays in it, Escape closes it, and closing gives focus back.
  React.useEffect(() => {
    if (!open) return
    const back = document.activeElement as HTMLElement | null
    const timer = window.setTimeout(() => box.current?.querySelector<HTMLElement>('button,a[href]')?.focus(), 40)
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { onClose(); return }
      if (e.key !== 'Tab' || !box.current) return
      const all = [...box.current.querySelectorAll<HTMLElement>('button:not([disabled]),a[href]')]
      const first = all[0], last = all[all.length - 1]
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus() }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus() }
    }
    document.addEventListener('keydown', key)
    return () => { window.clearTimeout(timer); document.removeEventListener('keydown', key); back?.focus() }
  }, [open, onClose])
  return <div aria-hidden={!open} style={{ position: 'fixed', inset: 0, zIndex: 50, pointerEvents: open ? 'auto' : 'none', visibility: open ? 'visible' : 'hidden', transition: 'visibility var(--ca-dur-base)' }}>
    <div onClick={onClose} style={{ position: 'absolute', inset: 0, background: 'var(--ca-bg-scrim)', opacity: open ? 1 : 0, transition: 'opacity var(--ca-dur-base) var(--ca-ease-forge)' }} />
    <aside ref={box} role="dialog" aria-modal="true" aria-label={title} style={{ position: 'absolute', top: 0, right: 0, bottom: 0, width: 'min(440px,100%)', display: 'flex', flexDirection: 'column', background: 'var(--al-band)', borderLeft: '1px solid var(--ca-border-subtle)', boxShadow: open ? 'var(--ca-shadow-drawer)' : 'none', transform: open ? 'none' : 'translateX(100%)', transition: 'transform var(--ca-dur-base) var(--ca-ease-forge)' }}>
      <div style={{ ...iron, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, padding: '20px 24px', borderBottom: '1px solid var(--ca-border-subtle)' }}><h2 style={{ ...name, fontSize: 'var(--ca-fs-h3)' }}>{title}</h2><TextLink onClick={onClose} style={{ minHeight: 44 }}>Close</TextLink></div>
      <div style={{ flex: 1, overflowY: 'auto', padding: '0 24px' }}>{items.length ? items.map((it, i) => <CartLineItem key={it.name + i} line={it} onQty={(n) => onQty(i, n)} onRemove={() => onRemove(i)} />) : <EmptyState style={{ marginTop: 32 }}>{emptyText}</EmptyState>}</div>
      {items.length ? <div style={{ padding: '20px 24px 24px', borderTop: '1px solid var(--ca-border-subtle)' }}><div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 16 }}><span style={{ ...label, color: 'var(--ca-text-body)' }}>Subtotal</span><span style={{ ...cost, fontSize: 'var(--ca-fs-h3)' }}>{subtotal}</span></div><Button block onClick={onCheckout}>Checkout</Button></div> : null}
    </aside>
  </div>
}

// ── Words from people, dates, plans and places
export function ReviewCard({ quote, by, rating }: { quote: string; by: string; rating?: number }) {
  return <figure className="al-frame al-lift" style={v({ ...panel, '--al-o': 0.45, '--al-in': '13px', margin: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 20, padding: '48px 34px 36px' })}><Setting />
    <blockquote style={{ margin: 0, flex: 1, fontWeight: 300, fontStyle: 'italic', fontSize: 'clamp(19px,2vw,22px)', lineHeight: 1.46, color: 'var(--ca-text-heading)', textWrap: 'balance' }}>{quote}</blockquote>
    <figcaption style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>{rating ? <span role="img" aria-label={`${rating} out of 5`} style={{ display: 'flex', gap: 7 }}>{[1, 2, 3, 4, 5].map((n) => <Lozenge key={n} size={15} style={{ opacity: n <= rating ? 1 : 0.25 }} />)}</span> : null}<span style={{ ...label, fontSize: 'var(--ca-fs-small)' }}>{by}</span></figcaption>
  </figure>
}

export function DateTile({ date, lit = false, size = 92 }: { date: string; lit?: boolean; size?: number }) {
  const bits = date.split(' '), num = bits.pop() ?? '', month = bits.join(' ')
  return <div style={{ position: 'relative', flex: 'none', width: size, height: size * 1.04, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 1 }}><Plaque q={size * 0.12} fill="linear-gradient(180deg,var(--ca-forge-600),var(--ca-forge-800) 60%)" inset={4} line="var(--ca-copper-400)" lineOpacity={lit ? 1 : 0.55} />{month ? <span style={{ ...label, position: 'relative', lineHeight: 1.1, color: 'var(--ca-cream-300)' }}>{month}</span> : null}<span style={{ ...display, position: 'relative', fontSize: size * 0.4, lineHeight: 1.05, fontVariantNumeric: 'lining-nums', color: 'var(--ca-copper-300)' }}>{num}</span></div>
}
export function EventRow({ day, date, time, title, place, href }: { day: string; date: string; time: string; title: string; place: string; href: string }) {
  const [hover, setHover] = React.useState(false)
  return <div className="al-row" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '14px 28px', padding: '18px 0', borderTop: '1px solid ' + (hover ? 'var(--ca-copper-600)' : 'var(--ca-border-subtle)'), transition: 'border var(--ca-dur-base)' }}>
    <DateTile date={date} lit={hover} />
    <div style={{ flex: '1 1 190px', minWidth: 0 }}><h3 style={{ ...name, fontSize: 'calc(var(--ca-fs-card-title) * 1.1)' }}>{title}</h3><div style={small}>{[day, time, place].filter(Boolean).join(' · ')}</div></div>
    <Button size="sm" variant="quiet" href={href}>Save a Spot</Button>
  </div>
}

export function PlanCard({ title, price, per, blurb, features, featured = false, href }: { title: string; price: string; per: string; blurb: string; features: string[]; featured?: boolean; href: string }) {
  return <article className="al-frame al-lift" style={v({ ...panel, '--al-o': featured ? 0.95 : 0.22, '--al-in': '13px', '--al-c': featured ? 'var(--ca-copper-300)' : 'var(--ca-copper-400)', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 12, padding: '46px 32px 36px', boxShadow: featured ? 'var(--ca-shadow-card),0 0 60px color-mix(in srgb,var(--al-glow) 14%,transparent)' : 'var(--ca-shadow-card)' })}>
    {featured ? <Setting /> : null}
    <h3 style={{ ...name, fontSize: 'calc(var(--ca-fs-card-title) * 1.1)' }}>{title}</h3>
    <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'center', gap: 8 }}><span style={{ ...cost, fontSize: 'var(--ca-fs-plan-price)', lineHeight: 1.1, color: featured ? 'var(--ca-copper-200)' : 'var(--ca-text-heading)' }}>{price}</span><span style={small}>{per}</span></div>
    {blurb ? <p style={{ ...text, maxWidth: '24ch' }}>{blurb}</p> : null}
    <i aria-hidden style={{ alignSelf: 'stretch', height: 1, margin: '6px 0', background: 'linear-gradient(90deg,transparent,var(--ca-copper-600),transparent)' }} />
    <ul style={{ listStyle: 'none', margin: 0, padding: '0 0 10px', flex: 1, display: 'flex', flexDirection: 'column', gap: 8 }}>{features.map((f, i) => <li key={f + i} style={{ ...text, textWrap: 'balance' }}>{f}</li>)}</ul>
    <Button block variant={featured ? 'metal' : 'quiet'} href={href} style={{ marginTop: 6 }}>Join</Button>
  </article>
}

export function OfferRow({ icon, title, line, meta, href }: { icon: AlloyIconName; title: string; line: string; meta: string; href: string }) {
  return <div className="al-row" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '12px 30px', padding: '24px 0', borderTop: '1px solid var(--ca-border-subtle)' }}><Ring size={84}><MetalIcon icon={icon} size={48} /></Ring><div style={{ flex: '1 1 200px', minWidth: 0 }}><h3 style={{ ...name, fontSize: 'calc(var(--ca-fs-card-title) * 1.15)' }}>{title}</h3>{line ? <p style={{ ...text, marginTop: 4 }}>{line}</p> : null}</div><div style={{ ...label, flex: '0 1 170px', fontSize: 'var(--ca-fs-small)' }}>{meta}</div><Button size="sm" variant="quiet" href={href}>Book</Button></div>
}

export function StepList({ items }: { items: { title: string; body: string; icon: AlloyIconName }[] }) {
  return <ol className="al-steps">{items.map((s, i) => <li key={s.title}>
    <div className="al-head"><i /><span style={{ position: 'relative', display: 'flex' }}><Ring ticks><MetalIcon icon={s.icon} size={66} /></Ring><span style={{ position: 'absolute', left: '50%', bottom: -15, transform: 'translateX(-50%)', width: 36, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Plaque q={7} fill="var(--ca-forge-800)" line="var(--ca-copper-400)" /><span style={{ ...display, position: 'relative', fontSize: 'var(--ca-fs-control)', lineHeight: 1, fontVariantNumeric: 'lining-nums', color: 'var(--ca-text-accent)' }}>{i + 1}</span></span></span><i /></div>
    <h3 style={{ ...name, fontSize: 'calc(var(--ca-fs-card-title) * 1.1)' }}>{s.title}</h3><p style={{ ...text, marginTop: 6, maxWidth: '26ch' }}>{s.body}</p>
  </li>)}</ol>
}

export function FeatureCard({ icon, title, children }: { icon: AlloyIconName; title: string; children: React.ReactNode }) {
  return <article style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}><Ring size={132} ticks style={{ marginBottom: 20 }}><MetalIcon icon={icon} size={66} /></Ring><h3 style={{ ...name, fontSize: 'var(--ca-fs-h3)' }}>{title}</h3><div style={{ ...text, marginTop: 10, maxWidth: '30ch', overflowWrap: 'anywhere' }}>{children}</div></article>
}

export function StatRow({ items }: { items: { label: string; value: string }[] }) {
  return <dl className="al-figures">{items.map((s, i) => <React.Fragment key={s.label}>{i ? <div aria-hidden className="al-between"><i /><Lozenge size={14} /><i /></div> : null}<div style={{ flex: '1 1 0', display: 'flex', flexDirection: 'column-reverse', gap: 2, padding: '0 12px' }}><dt style={{ ...text, color: 'var(--ca-cream-300)' }}>{s.label}</dt><dd className="al-foil" style={{ ...display, margin: 0, paddingBottom: 2, fontSize: 'clamp(32px,4vw,var(--ca-fs-figure))', lineHeight: 1.2, fontVariantNumeric: 'lining-nums' }}>{s.value}</dd></div></React.Fragment>)}</dl>
}

export function StorySplit({ paragraphs, image, alt }: { paragraphs: string[]; image?: string; alt?: string }) {
  return <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,340px),1fr))', gap: '40px 72px', alignItems: 'center' }}>
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>{paragraphs.map((p, i) => <p key={i} style={{ ...text, maxWidth: '44ch', fontWeight: 300, fontSize: 'clamp(19px,2vw,22px)' }}>{p}</p>)}</div>
    {image ? <Picture src={image} alt={alt} /> : null}
  </div>
}

export function PhotoGrid({ items }: { items: { image: string; alt: string }[] }) {
  return <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,minmax(0,1fr))', gridAutoRows: 'minmax(96px,14vw)', gridAutoFlow: 'dense', gap: 'var(--ca-space-3)' }}>{items.map((p, i) => <Picture key={p.image + i} src={p.image} alt={p.alt} fine={i > 0} ratio="auto" style={i === 0 ? { gridColumn: 'span 2', gridRow: 'span 2' } : undefined} />)}</div>
}

export function PlaceCard({ title, place, body, image, href }: { title: string; place: string; body: string; image?: string | null; href: string }) {
  return <article className="al-lift" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>{image ? <Picture src={image} fine ratio="1.15 / 1" style={{ marginBottom: 14 }} /> : <div aria-hidden style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}><Lozenge size={22} /><i style={{ flex: 1, height: 1, background: 'linear-gradient(90deg,var(--ca-copper-500),transparent)' }} /></div>}{place ? <div style={label}>{place}</div> : null}<h3 style={{ ...name, fontSize: 'var(--ca-fs-h3)' }}>{title}</h3>{body ? <p style={{ ...text, flex: 1 }}>{body}</p> : null}<div style={{ marginTop: 8 }}><TextLink href={href}>See the group</TextLink></div></article>
}

export function LibraryCard({ title, kind, meta, image, href }: { title: string; kind: string; meta: string; image?: string | null; href: string }) {
  const [hover, setHover] = React.useState(false)
  return <a href={href} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} style={{ display: 'flex', alignItems: 'center', gap: 18, minWidth: 0, color: 'inherit', textDecoration: 'none' }}><Picture src={image} lit={hover} fine ratio="1 / 1" style={{ flex: 'none', width: 108 }} /><span style={{ minWidth: 0, display: 'block' }}><span style={{ ...label, display: 'block' }}>{kind}</span><span style={{ ...name, display: 'block', margin: '4px 0 6px', color: hover ? 'var(--ca-text-accent)' : 'var(--ca-text-heading)' }}>{title}</span><span style={small}>{meta}</span></span></a>
}

export function LocationPanel({ address, items }: { address: string; items: { label: string; value?: string }[] }) {
  return <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,320px),1fr))', gap: '32px 72px', alignItems: 'center' }}>{address ? <div style={{ ...name, fontSize: 'clamp(24px,3vw,32px)', textWrap: 'balance' }}>{address}</div> : null}<dl style={{ margin: 0, borderTop: '1px solid var(--ca-border-subtle)' }}>{items.filter((r) => r.value).map((r) => <div key={r.label} style={{ display: 'flex', alignItems: 'baseline', gap: 16, padding: '13px 0', borderBottom: '1px solid var(--ca-border-subtle)' }}><dt style={{ ...label, flex: '0 0 92px' }}>{r.label}</dt><dd style={{ margin: 0, fontSize: 'var(--ca-fs-control)', overflowWrap: 'anywhere' }}>{r.value}</dd></div>)}</dl></div>
}

// ── SpotlightDoor: one plate at the top, then etched doors
export function SpotlightDoor({ title, meta, variant = 'card', primary = false, href }: { title: string; meta?: string; variant?: 'button' | 'card' | 'text'; primary?: boolean; href: string }) {
  const [hover, setHover] = React.useState(false)
  if (primary) return <Button block size="lg" href={href}>{title}</Button>
  if (variant === 'button') return <Button block variant="quiet" href={href}>{title}</Button>
  const line = variant === 'text'
  return <a href={href} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 14, minHeight: line ? 52 : 74, padding: line ? '10px 2px' : '12px 16px', textDecoration: 'none', color: 'inherit', borderBottom: line ? '1px solid ' + (hover ? 'var(--ca-copper-600)' : 'var(--ca-border-subtle)') : undefined }}>
    {line ? null : <Plaque q={10} fill={hover ? 'var(--ca-surface-raised)' : 'var(--al-card)'} line={hover ? 'var(--ca-copper-300)' : 'var(--ca-copper-500)'} lineOpacity={hover ? 0.9 : 0.5} />}
    {line ? null : <span style={{ position: 'relative', flex: 'none', display: 'flex', justifyContent: 'center', width: 30 }}><Lozenge /></span>}
    <span style={{ position: 'relative', flex: 1, minWidth: 0 }}><span style={{ ...name, display: 'block', fontSize: 'var(--ca-fs-door)', color: line || hover ? 'var(--ca-text-accent)' : 'var(--ca-text-heading)' }}>{title}</span>{meta && !line ? <span style={{ ...small, display: 'block', fontSize: 'var(--ca-fs-meta)', overflowWrap: 'anywhere' }}>{meta}</span> : null}</span>
    <i aria-hidden style={{ position: 'relative', marginRight: 4, flex: 'none', width: 7, height: 7, borderRight: '1px solid var(--ca-copper-400)', borderTop: '1px solid var(--ca-copper-400)', transform: 'rotate(45deg)' }} />
  </a>
}

/** A struck plaque around anything, for the Spotlight's card wall. */
export function Struck({ q = 14, children, href }: { q?: number; children: React.ReactNode; href: string }) {
  return <a href={href} style={{ position: 'relative', aspectRatio: '1 / .98', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4, padding: 14, textAlign: 'center', textDecoration: 'none', color: 'inherit' }}><Plaque q={q} fill="var(--al-card)" inset={6} line="var(--ca-copper-500)" lineOpacity={0.7} /><span style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, maxWidth: '100%' }}>{children}</span></a>
}
