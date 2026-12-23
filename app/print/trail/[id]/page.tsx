import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { getMyProfileId } from '@/lib/auth'
import { huntSwitchOn } from '@/lib/hunts/flags'
import { loadStopCodes } from '@/lib/hunts/stop-codes'
import { renderQrSvg } from '@/lib/qr/render'
import { appOrigin } from '@/lib/sites/host'
import { PrintButton } from './print-button'

// THE STOP SIGNS (LIVE-4740, docs/hunts/PLACEMENT-KIT.md): one page per stop, outside the (main) shell so
// it prints with no menus. Each sign carries the QR code and the same code in plain type, for anyone who
// cannot scan. Only a person who may post signs on this Trail sees it; anyone else gets a 404.
export const metadata: Metadata = { title: 'Print stop codes', robots: { index: false } }
export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f-]{36}$/i

export default async function PrintStopCodesPage({ params }: { params: Promise<{ id: string }> }) {
  if (!huntSwitchOn('authoring') || !huntSwitchOn('claims')) notFound()
  const { id } = await params
  if (!UUID.test(id)) notFound()
  const profileId = await getMyProfileId()
  if (!profileId) redirect(`/sign-in?next=/print/trail/${id}`)
  const codes = await loadStopCodes(id, { profileId })
  if (!codes?.length) notFound()
  const signs = await Promise.all(codes.map(async (c) => ({ ...c, svg: await renderQrSvg(`${appOrigin()}/hunts/p/${encodeURIComponent(c.code)}`, 520) })))

  return (
    <div className="min-h-screen bg-canvas">
      <style>{`@media print { @page { margin: 12mm; } html, body { background: #fff; } }`}</style>
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-3 border-b border-border bg-surface px-4 py-3 print:hidden">
        <Link href={`/hunts/edit/${id}`} className="text-body-sm text-text underline underline-offset-4">Back to the trail</Link>
        <p className="mr-auto text-body-sm text-muted">One page per stop. Scan each one with your phone before you put it up.</p>
        <PrintButton />
      </div>
      <main className="mx-auto max-w-[820px] space-y-6 p-6 print:space-y-0 print:p-0">
        <h1 className="sr-only">Stop codes</h1>
        {signs.map((s) => (
          // KEEP bg-white: these signs are printed, and paper is white whatever the screen theme is.
          <section key={s.code} className="flex break-after-page flex-col items-center gap-6 rounded-card border border-border bg-white px-10 py-12 text-center last:break-after-auto print:rounded-none print:border-0">
            <p className="text-body font-semibold text-muted">Stop {s.stop}</p>
            <h2 className="text-page-title font-bold text-text">{s.place}</h2>
            <div className="h-[380px] w-[380px] max-w-full [&>svg]:h-full [&>svg]:w-full" role="img" aria-label={`QR code for ${s.place}`} dangerouslySetInnerHTML={{ __html: s.svg }} />
            <p className="text-body-lg text-text">Point your camera here. No camera? Type this code on the trail page.</p>
            <p className="font-mono text-page-title font-bold text-text">{s.code}</p>
          </section>
        ))}
      </main>
    </div>
  )
}
