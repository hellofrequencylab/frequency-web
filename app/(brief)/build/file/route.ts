import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { NextResponse, type NextRequest } from 'next/server'
import { getBuildViewer } from '@/lib/build-access/store'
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
  const item = Object.prototype.hasOwnProperty.call(GATED_BUILD_FILES, file) ? GATED_BUILD_FILES[file] : null
  const read = Object.prototype.hasOwnProperty.call(READ, file) ? READ[file] : null
  if (!item || !read) return new NextResponse('Not found', { status: 404 })

  const viewer = await getBuildViewer()
  if (!viewer.isStaff && !viewer.openable.has(item)) {
    const href = viewer.library.items.find((i) => i.slug === item)?.href ?? '/build'
    return NextResponse.redirect(new URL(href, request.url), 307)
  }

  const bytes = await read()
  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${path.basename(file)}"`,
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex, nofollow, noarchive',
    },
  })
}
