/* eslint-disable @next/next/no-img-element -- the owner's logo and cover are stored uploads, never routed through /_next/image (PERF-012) */
import type { CSSProperties, ReactNode } from 'react'
import { SpotlightDoor } from '@/components/sites/copper-armory-kit'
import { ALLOY_KIT_CSS } from '@/components/sites/alloy-css'
import { COPPER_ARMORY_FONT_CLASS } from '@/components/sites/copper-armory-fonts'
import type { AlloyKitLayoutId } from '@/lib/spotlight/layouts'
import type { AlloySpotlightContent, AlloySpotlightDoor } from '@/lib/spotlight/alloy-space-page'

// THE ALLOY SPOTLIGHT (LIVE-4291): six link-in-bio looks (Stack, Card wall, Story, Calendar first, Shop front, Profile) in
// Night or Day, in the metal the owner picked (copper, brass or steel), with the three door styles (button, card, text).
// Every word and picture is the Space's own (lib/spotlight/alloy-space-page.ts); Calendar first and Shop front lead with
// the owner's doors until the Spotlight carries live dates and pieces.

const caps: CSSProperties = { fontFamily: 'var(--ca-font-display)', fontWeight: 500, letterSpacing: 'var(--ca-ls-label)', textTransform: 'uppercase' }
const col: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 14, padding: '28px 18px 24px' }

/** The owner's logo on a plate, else the name's first letter struck into it. */
function Plate({ c, s = 64 }: { c: AlloySpotlightContent; s?: number }) {
  const frame: CSSProperties = { flex: 'none', width: s, height: s, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', background: 'var(--ca-surface-card)', border: '1px solid var(--ca-copper-600)', borderRadius: 'var(--ca-radius-lg)' }
  if (c.mark) return <div style={frame}><img src={c.mark} alt="" style={{ height: '62%', maxWidth: '80%', objectFit: 'contain' }} /></div>
  return <div aria-hidden style={{ ...frame, ...caps, fontWeight: 700, fontSize: Math.round(s * 0.46), color: 'var(--ca-copper-300)' }}>{c.name.trim().charAt(0) || 'A'}</div>
}
function Name({ name, size = 'var(--ca-fs-nav)' }: { name: string; size?: string }) {
  return <h1 style={{ ...caps, margin: 0, fontWeight: 700, fontSize: size, lineHeight: 1.1, color: 'var(--ca-text-heading)' }}>{name}</h1>
}
function Line({ text }: { text: string | null }) {
  return text ? <p style={{ margin: 0, fontSize: 'var(--ca-fs-small)', lineHeight: 1.35, color: 'var(--ca-text-body)' }}>{text}</p> : null
}
function Main({ c }: { c: AlloySpotlightContent }) {
  return <SpotlightDoor primary variant="button" title={c.main.label} href={c.main.href} />
}
function Badge() {
  return <a href="https://frequencylocal.com/spaces" style={{ display: 'block', textAlign: 'center', ...caps, fontSize: 'var(--ca-fs-badge-sub)', letterSpacing: '.14em', color: 'var(--ca-text-muted)', paddingTop: 4, textDecoration: 'none' }}>Made on Frequency</a>
}
function Doors({ doors, force }: { doors: AlloySpotlightDoor[]; force?: 'text' }) {
  if (!doors.length) return null
  return <div style={{ display: 'flex', flexDirection: 'column', gap: doors.every((d) => (force ?? d.style) === 'text') ? 0 : 10 }}>{doors.map((d) => (
    <SpotlightDoor key={d.href + d.title} variant={force ?? d.style} title={d.title} meta={d.meta} href={d.href} />
  ))}</div>
}
function Head({ c }: { c: AlloySpotlightContent }) {
  return <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}><Plate c={c} s={44} /><Name name={c.name} size="var(--ca-fs-control)" /></div>
}

function body(look: string, c: AlloySpotlightContent): ReactNode {
  switch (look) {
    case 'card-wall':
      return <div style={col}>
        <Head c={c} />
        <Main c={c} />
        {c.doors.length ? <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>{c.doors.map((d) => (
          <a key={d.href + d.title} href={d.href} style={{ aspectRatio: '1', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', gap: 4, padding: 12, textAlign: 'left', textDecoration: 'none', fontFamily: 'var(--ca-font-body)', background: 'var(--ca-surface-card)', border: '1px solid var(--ca-border-subtle)', borderRadius: 'var(--ca-radius-lg)', boxShadow: 'var(--ca-shadow-card)' }}>
            <i style={{ width: 10, height: 10, marginBottom: 'auto', background: 'var(--ca-copper-500)', transform: 'rotate(45deg)' }}></i>
            <span style={{ ...caps, fontSize: 'var(--ca-fs-control)', lineHeight: 1.15, color: 'var(--ca-text-heading)' }}>{d.title}</span>
            <span style={{ fontSize: 'var(--ca-fs-badge-sub)', color: 'var(--ca-text-muted)', overflowWrap: 'anywhere' }}>{d.meta}</span>
          </a>
        ))}</div> : null}
        <Badge />
      </div>
    case 'story':
      return <div>
        {c.cover ? <img src={c.cover} alt="" style={{ width: '100%', height: 330, objectFit: 'cover', display: 'block' }} /> : null}
        <div style={{ ...col, paddingTop: 20 }}>
          <Name name={c.name} size="clamp(28px,8vw,32px)" />
          <Line text={c.line} />
          <Main c={c} />
          <Doors doors={c.doors.slice(0, 3)} force="text" />
          <Badge />
        </div>
      </div>
    case 'calendar-first':
    case 'shop-front':
      return <div style={col}>
        <Head c={c} />
        <Line text={c.line} />
        <Main c={c} />
        <Doors doors={c.doors.slice(0, 4)} />
        <Badge />
      </div>
    case 'profile':
      return <div style={{ ...col, alignItems: 'stretch' }}>
        {c.cover ? <div style={{ aspectRatio: '1 / 1.05', borderRadius: 'var(--ca-radius-lg)', overflow: 'hidden', border: '1px solid var(--ca-border-subtle)' }}><img src={c.cover} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /></div> : <Plate c={c} s={96} />}
        <Name name={c.name} />
        <Line text={c.line} />
        <Main c={c} />
        <Doors doors={c.doors.slice(0, 2)} />
        <Badge />
      </div>
    default:
      return <div style={col}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, textAlign: 'center' }}><Plate c={c} /><Name name={c.name} /><Line text={c.line} /></div>
        <Main c={c} />
        <Doors doors={c.doors} />
        <Badge />
      </div>
  }
}

export function AlloyKitSpotlightLayout({ layout, content }: { layout: AlloyKitLayoutId; content: AlloySpotlightContent }) {
  const look = layout.split(':')[1] ?? 'stack'
  return <div className={COPPER_ARMORY_FONT_CLASS}>
    <style>{ALLOY_KIT_CSS}</style>
    <div data-house-theme="alloy" data-ca-mode={content.mode} data-ca-metal={content.metal === 'copper' ? undefined : content.metal} data-ca-corners="forged" data-ca-spacing="standard" style={{ minHeight: '100vh' }}>
      <div style={{ width: '100%', maxWidth: 480, margin: '0 auto' }}>{body(look, content)}</div>
    </div>
  </div>
}
