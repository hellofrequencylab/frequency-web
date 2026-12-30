import { ownMapDocument } from '@/components/frequency/site/pages/system-map/own-document'

// The public copy of Mindmap Studio's renderer, for guests on /tools/mindmap. It is the same empty document the
// member app frames at /apps/mindmap-studio/canvas: it holds no map, reads nothing and carries no Frequency data
// (forOwnMaps strips Frequency's own passages). The page sends a map in with postMessage and frames this in a
// sandbox with an opaque origin. Identical for every visitor, so it is built once and served from the edge.
export const dynamic = 'force-static'

export async function GET() {
  return new Response(await ownMapDocument(), {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  })
}
