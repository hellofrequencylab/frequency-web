/* eslint-disable @next/next/no-img-element -- the owner's logo and cover are stored uploads, never routed through /_next/image (PERF-012) */
import type { CSSProperties, ReactNode } from 'react'
import { Lozenge, Picture, Ring, SpotlightDoor, Struck } from '@/components/sites/alloy-kit'
import { ALLOY_KIT_CSS } from '@/components/sites/alloy-css'
import { ALLOY_FONT_CLASS } from '@/components/sites/alloy-fonts'
import type { AlloyKitLayoutId } from '@/lib/spotlight/layouts'
import type { AlloySpotlightContent, AlloySpotlightDoor } from '@/lib/spotlight/alloy-space-page'

// THE ALLOY SPOTLIGHT (LIVE-4291, redrawn at the forge for LIVE-4490): six link-in-bio looks (Stack, Card wall, Story, Calendar
// first, Shop front, Profile), dark only, in the metal the owner picked, with the three door styles (button, card, text). One
// solid plate per page: the main call. Every word and picture is the Space's own (lib/spotlight/alloy-space-page.ts); Calendar
// first and Shop front lead with the owner's doors until the Spotlight carries live dates and pieces.

const name: CSSProperties = { margin: 0, fontFamily: 'var(--ca-font-display)', fontWeight: 500, letterSpacing: 'var(--ca-ls-label)', color: 'var(--ca-text-heading)' }
const col: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 16, padding: '30px 18px 26px' }

/** The owner's logo in an engraved ring, else the name's first letter in foil. */
function Mark({ c, s = 92 }: { c: AlloySpotlightContent; s?: number }) {
  return <Ring size={s} ticks lit>{c.mark
    ? <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: s * 0.7, height: s * 0.7, borderRadius: '50%', overflow: 'hidden', background: 'var(--ca-forge-800)' }}><img src={c.mark} alt="" style={{ maxWidth: '78%', maxHeight: '70%', objectFit: 'contain' }} /></span>
    : <span aria-hidden className="al-title al-foil" style={{ fontSize: s * 0.42, lineHeight: 1, paddingBottom: 0 }}>{c.name.trim().charAt(0) || 'A'}</span>}</Ring>
}
function Name({ children, size = 'clamp(28px,8vw,34px)' }: { children: string; size?: string }) {
  return <h1 className="al-title al-foil" style={{ margin: 0, fontSize: size, overflowWrap: 'anywhere' }}>{children}</h1>
}
function Line({ text }: { text: string | null }) {
  return text ? <p style={{ margin: 0, maxWidth: '30ch', fontSize: 'var(--ca-fs-control)', lineHeight: 1.45, color: 'var(--ca-text-body)', textWrap: 'balance' }}>{text}</p> : null
}
function Main({ c }: { c: AlloySpotlightContent }) {
  return <SpotlightDoor primary title={c.main.label} href={c.main.href} />
}
function Badge() {
  return <a href="https://frequencylocal.com/spaces" style={{ display: 'block', textAlign: 'center', fontFamily: 'var(--ca-font-display)', fontWeight: 500, fontSize: 'var(--ca-fs-badge-sub)', letterSpacing: '.08em', color: 'var(--ca-text-muted)', paddingTop: 8, textDecoration: 'none' }}>Made on Frequency</a>
}
function Doors({ doors, force }: { doors: AlloySpotlightDoor[]; force?: 'text' }) {
  if (!doors.length) return null
  return <div style={{ display: 'flex', flexDirection: 'column', gap: doors.every((d) => (force ?? d.style) === 'text') ? 0 : 10 }}>{doors.map((d) => (
    <SpotlightDoor key={d.href + d.title} variant={force ?? d.style} title={d.title} meta={d.meta} href={d.href} />
  ))}</div>
}
function Head({ c, s }: { c: AlloySpotlightContent; s?: number }) {
  return <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14, textAlign: 'center', paddingBottom: 4 }}><Mark c={c} s={s} /><Name>{c.name}</Name><Line text={c.line} /></div>
}

function body(look: string, c: AlloySpotlightContent): ReactNode {
  switch (look) {
    case 'card-wall':
      return <div style={col}>
        <Head c={c} s={72} />
        <Main c={c} />
        {c.doors.length ? <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>{c.doors.map((d) => (
          <Struck key={d.href + d.title} href={d.href}>
            <Lozenge size={30} />
            <span style={{ ...name, fontSize: 'var(--ca-fs-door)', lineHeight: 1.2 }}>{d.title}</span>
            <span style={{ fontSize: 'var(--ca-fs-micro)', lineHeight: 1.3, color: 'var(--ca-text-muted)', overflowWrap: 'anywhere' }}>{d.meta}</span>
          </Struck>
        ))}</div> : null}
        <Badge />
      </div>
    case 'story':
      return <div style={{ position: 'relative', minHeight: '100vh', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end' }}>
        <div aria-hidden style={{ position: 'absolute', inset: 0, background: 'var(--ca-forge-950)' }}>
          {c.cover ? <img src={c.cover} alt="" style={{ width: '100%', height: '72%', objectFit: 'cover', display: 'block' }} /> : null}
          <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(0deg,var(--ca-forge-950) 30%,color-mix(in srgb,var(--ca-forge-950) 82%,transparent) 50%,color-mix(in srgb,var(--ca-forge-950) 12%,transparent) 78%,color-mix(in srgb,var(--ca-forge-950) 50%,transparent))' }} />
        </div>
        <div style={{ ...col, position: 'relative', padding: '46vh 22px 24px' }}>
          <Name size="clamp(34px,10vw,42px)">{c.name}</Name>
          <Line text={c.line} />
          <Main c={c} />
          <Doors doors={c.doors.slice(0, 3)} force="text" />
          <Badge />
        </div>
      </div>
    case 'calendar-first':
    case 'shop-front':
      return <div style={col}>
        {c.cover ? <Picture src={c.cover} ratio={look === 'shop-front' ? '1.1 / 1' : '1.6 / 1'} /> : null}
        <Head c={c} s={72} />
        <Main c={c} />
        <Doors doors={c.doors.slice(0, 4)} />
        <Badge />
      </div>
    case 'profile':
      return <div style={col}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 12 }}>
          {c.cover ? <Ring size={236} ticks lit><span style={{ display: 'block', width: 192, height: 192, borderRadius: '50%', overflow: 'hidden', boxShadow: 'var(--ca-shadow-card)' }}><img src={c.cover} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} /></span></Ring> : <Mark c={c} s={160} />}
          <Name>{c.name}</Name>
          <Line text={c.line} />
        </div>
        <Main c={c} />
        <Doors doors={c.doors.slice(0, 3)} force="text" />
        <Badge />
      </div>
    default:
      return <div style={col}>
        <Head c={c} />
        <Main c={c} />
        <Doors doors={c.doors} />
        <Badge />
      </div>
  }
}

export function AlloyKitSpotlightLayout({ layout, content }: { layout: AlloyKitLayoutId; content: AlloySpotlightContent }) {
  const look = layout.split(':')[1] ?? 'stack'
  return <div className={ALLOY_FONT_CLASS}>
    <style>{ALLOY_KIT_CSS}</style>
    <div data-house-theme="alloy" data-ca-metal={content.metal === 'gold' ? undefined : content.metal} data-ca-corners="forged" data-ca-spacing="standard">
      <div style={{ width: '100%', maxWidth: 480, minHeight: '100vh', margin: '0 auto', background: 'radial-gradient(90% 320px at 50% 0,color-mix(in srgb,var(--al-glow) 12%,transparent),transparent)' }}>{body(look, content)}</div>
    </div>
  </div>
}
