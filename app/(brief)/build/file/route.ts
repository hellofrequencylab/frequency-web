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

export async function GET(request: NextRequest) {
  const file = request.nextUrl.searchParams.get('f') ?? ''
  const item = Object.prototype.hasOwnProperty.call(GATED_BUILD_FILES, file) ? GATED_BUILD_FILES[file] : null
  if (!item) return new NextResponse('Not found', { status: 404 })

  const viewer = await getBuildViewer()
  if (!viewer.isStaff && !viewer.openable.has(item)) {
    const href = viewer.library.items.find((i) => i.slug === item)?.href ?? '/build'
    return NextResponse.redirect(new URL(href, request.url), 307)
  }

  const bytes = await readFile(path.join(process.cwd(), 'public', file))
  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${path.basename(file)}"`,
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex, nofollow, noarchive',
    },
  })
}
