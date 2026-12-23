import { mapDocument } from './map-document'

// The marketing layout already supplies the site header, main landmark and
// footer. Keep the map's controls, gestures and offline export self-contained.
export async function FrequencySystemMap({ catalog }: { catalog?: Parameters<typeof mapDocument>[0] }) {
  const html = await mapDocument(catalog)
  return (
    <section aria-labelledby="system-map-heading">
      <h1 id="system-map-heading" className="sr-only">Frequency system map</h1>
      <iframe
        title="Frequency system map"
        srcDoc={html}
        style={{ display: 'block', width: '100%', height: 'max(540px, calc(100dvh - var(--fq-site-nav-rest, 84px)))', border: 0 }}
      />
    </section>
  )
}
