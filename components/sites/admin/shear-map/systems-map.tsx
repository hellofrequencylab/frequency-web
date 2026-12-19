import { SHEAR_FONT_CLASS } from '@/components/sites/shear-fonts'
import { mapDocument } from './map-document'
import { MapFrame } from './map-frame'

export async function ShearSystemsMap({ overview }: { overview: string }) {
  const html = await mapDocument(overview)
  return (
    <main className={SHEAR_FONT_CLASS} style={{ display: 'flex', flexDirection: 'column', height: '100dvh', background: '#F3F5EF', color: '#24341e' }}>
      <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '12px 5%', fontFamily: 'var(--font-shk-sans), sans-serif', fontSize: 14 }}>
        <h1 style={{ fontSize: 'inherit', margin: 0 }}>Healing Collective · Admin</h1>
        <a href="/map" style={{ color: 'inherit', textDecoration: 'underline', textUnderlineOffset: 4 }}>Visitor map</a>
      </header>
      {html ? <MapFrame html={html} /> : <p role="status" style={{ padding: '5%' }}>This map needs a reviewed copy of the Collective overview. The visitor map is still available.</p>}
    </main>
  )
}
