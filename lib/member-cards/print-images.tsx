// PRINTED MEMBER CARDS, the per-card pictures (LIVE-4886). InstantCard prints the big member number and a
// Business's logo as photo fields, so each is drawn here as a transparent PNG at the template frame's own
// size (InstantCard stretches a photo to its frame, so a wrong shape would distort it). The number is
// Unbounded 700 at 230px, right-aligned the way design_handoff/member-cards/fields-v3.json places it;
// the Founder number is the iridescent fill (sample-number-founder.png). Server only, staff path only.

import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ImageResponse } from 'next/og'
import { fetchRemoteImage } from '@/lib/og/remote-image'

type Design = 'crew' | 'business' | 'founder'

/** The Big number frame per template (InstantCard studio, 2026-12-03) and its fill. */
const NUMBER_FRAME: Record<Design, { w: number; h: number; fill: string }> = {
  crew: { w: 778, h: 230, fill: 'rgb(42, 26, 69)' },
  business: { w: 587, h: 230, fill: 'rgb(211, 230, 247)' }, // soft sky tint (LIVE-4976, design-system Business face)
  founder: {
    w: 772,
    h: 230,
    fill: 'linear-gradient(100deg, #EE9EDA 0%, #E6CDF4 18%, #8FE4FF 34%, #C6FBC4 50%, #F6E7A2 62%, #FFCDB2 72%, #FF9FD2 86%, #E6CDF4 100%)',
  },
}
const LOGO_FRAME = 132

// One literal path, so the tracer ships exactly this face (see lib/og/load-stage-fonts.ts).
const readUnboundedBold = () => readFile(join(process.cwd(), 'public/fonts/stage', 'Unbounded-Bold.ttf'))

/** The number as printed: at least four digits. */
export function cardNumberText(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(4, '0')
}

/** Unbounded digits run about 0.8em wide ("1" about 0.55em); step the size down only when it would overflow. */
export function numberFontSize(text: string, frameW: number): number {
  const em = [...text].reduce((s, c) => s + (c === '1' ? 0.55 : 0.8), 0)
  return Math.min(230, Math.floor(frameW / Math.max(em, 0.1)))
}

async function pngDataUri(res: ImageResponse): Promise<string> {
  return `data:image/png;base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}`
}

/** The big member number for a design, as a PNG data URI at the frame's size. */
export async function bigNumberPng(design: Design, cardNumber: number): Promise<string> {
  const f = NUMBER_FRAME[design]
  const text = cardNumberText(cardNumber)
  const buf = await readUnboundedBold()
  const font = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer
  const gradient = f.fill.startsWith('linear-gradient')
  return pngDataUri(
    new ImageResponse(
      (
        <div style={{ display: 'flex', width: '100%', height: '100%', alignItems: 'center', justifyContent: 'flex-end' }}>
          <div
            style={{
              display: 'flex',
              fontFamily: 'Unbounded',
              fontWeight: 700,
              fontSize: numberFontSize(text, f.w),
              lineHeight: 1,
              ...(gradient ? { backgroundImage: f.fill, backgroundClip: 'text', color: 'transparent' } : { color: f.fill }),
            }}
          >
            {text}
          </div>
        </div>
      ),
      { width: f.w, height: f.h, fonts: [{ name: 'Unbounded', data: font, weight: 700, style: 'normal' }] },
    ),
  )
}

/** A Space's logo fitted into the Business logo frame, or null when it cannot be read as an image. */
export async function businessLogoPng(logoUrl: string | null): Promise<string | null> {
  const src = logoUrl ? await fetchRemoteImage(logoUrl) : null
  if (!src) return null
  return pngDataUri(
    new ImageResponse(
      (
        <div style={{ display: 'flex', width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- Satori renders raw elements */}
          <img src={src} alt="" width={LOGO_FRAME} height={LOGO_FRAME} style={{ objectFit: 'contain' }} />
        </div>
      ),
      { width: LOGO_FRAME, height: LOGO_FRAME },
    ),
  )
}
