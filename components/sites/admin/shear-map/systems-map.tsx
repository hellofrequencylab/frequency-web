import 'server-only'
import Link from 'next/link'
import { SHEAR_FONT_CLASS } from '@/components/sites/shear-fonts'
import { SHEAR_TOKENS_CSS } from '@/lib/theme/shear'
import { mapDocument } from './map-document'
import { MapFrame } from './map-frame'

export async function ShearSystemsMap({ overview, canEstimate }: { overview: string; canEstimate: boolean }) {
  const Calculator = canEstimate ? (await import('./earnings')).Earnings : null
  const html = await mapDocument(overview, SHEAR_TOKENS_CSS)
  return (
    <main data-house-theme="shear" className={SHEAR_FONT_CLASS} style={{ display: 'flex', flexDirection: 'column', height: '100dvh', background: 'var(--shk-bg)', color: 'var(--shk-ink)' }}>
      <style>{SHEAR_TOKENS_CSS}</style>
      <header style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '12px 5%', fontFamily: 'var(--font-shk-sans), sans-serif', fontSize: 14 }}>
        <h1 style={{ fontSize: 'inherit', margin: 0 }}>Healing Collective · Admin</h1>
        {Calculator && <Calculator share={20} discount={25} />}
        <Link href="/map" prefetch={false} style={{ color: 'inherit', textDecoration: 'underline', textUnderlineOffset: 4 }}>Visitor map</Link>
      </header>
      {html ? <MapFrame html={html} /> : <p role="status" style={{ padding: '5%' }}>This map needs a reviewed copy of the Collective overview. The visitor map is still available.</p>}
    </main>
  )
}
