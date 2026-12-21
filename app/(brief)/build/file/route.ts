import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { NextResponse, type NextRequest } from 'next/server'
import { getBuildViewer } from '@/lib/build-access/store'
import { getPlatformSetting } from '@/lib/platform-flags'
import { GATED_BUILD_FILES } from '@/lib/build-access/files'

// /build/file?f=/downloads/<name>.pdf (SCAN-1619). The proxy rewrites every request for a gated /build PDF here, so
// the file's own URL never serves it as a static asset. A viewer who may open the item the file belongs to gets the
// PDF (never cached by a shared cache); anyone else is sent to that item's page, which shows the library's lock
// panel and its sign-in.
export const dynamic = 'force-dynamic'

// One literal read per file, so the function tracer bundles exactly these two PDFs and never globs public/
// (scripts/build-fanout.test.ts). Keyed like GATED_BUILD_FILES; a file with no reader is a 404.
const READ: Record<string, () => Promise<Buffer>> = {
  '/downloads/frequency-coo-role-and-requirements.pdf': () =>
    readFile(path.join(process.cwd(), 'public', 'downloads', 'frequency-coo-role-and-requirements.pdf')),
  '/downloads/frequency-coo-job-description.pdf': () =>
    readFile(path.join(process.cwd(), 'public', 'downloads', 'frequency-coo-job-description.pdf')),
}

export async function GET(request: NextRequest) {
  const file = request.nextUrl.searchParams.get('f') ?? ''
  const noStore = { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow, noarchive' }
  const plan = file === 'Frequency-Ownership-Plan.pdf'
  const item = plan ? 'founding' : Object.prototype.hasOwnProperty.call(GATED_BUILD_FILES, file) ? GATED_BUILD_FILES[file] : null
  const read = Object.prototype.hasOwnProperty.call(READ, file) ? READ[file] : null
  if (!item || (!plan && !read)) return new NextResponse('Not found', { status: 404, headers: noStore })

  const viewer = await getBuildViewer()
  if (!viewer.profileId || !viewer.openable.has(item)) {
    const href = viewer.library.items.find((i) => i.slug === item)?.href ?? '/build'
    return NextResponse.redirect(new URL(href, request.url), { status: 307, headers: noStore })
  }

  // Load the private document only after authorization. No static file or signed URL.
  const bytes = read ? await read() : Buffer.from(await getPlatformSetting('build_founding_pdf_v1', ''), 'base64')
  if (bytes.subarray(0, 5).toString() !== '%PDF-' || !bytes.subarray(-64).includes('%%EOF')) {
    return new NextResponse('Document unavailable', { status: 503, headers: noStore })
  }
  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${path.basename(file)}"`,
      ...noStore,
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
