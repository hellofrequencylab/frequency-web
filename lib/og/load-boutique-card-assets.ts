import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

// THE BOUTIQUE SHARE CARD'S FILES (LIVE-4281). The theme's display face (Playfair 2.0, light roman and italic), its label face
// (Mona Sans medium) and the golden-hour portrait, all committed under public/ and read from disk, never fetched.
// Each read is a LITERAL path so @vercel/nft ships exactly these four files to the one route that opens them and globs nothing
// (lib/og/local-image.ts explains the 612 MB lesson). Memoised once every read succeeds.

const detach = (buf: Buffer): ArrayBuffer => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer
const dataUrl = (buf: Buffer, type: string) => `data:${type};base64,${buf.toString('base64')}`

const readDisplay = () => readFile(join(process.cwd(), 'public/fonts', 'Playfair-Light.woff')).then(detach)
const readItalic = () => readFile(join(process.cwd(), 'public/fonts', 'Playfair-LightItalic.woff')).then(detach)
const readLabel = () => readFile(join(process.cwd(), 'public/fonts', 'MonaSans-Medium.woff')).then(detach)
const readPortrait = () => readFile(join(process.cwd(), 'public/sites/boutique/og', 'portrait.jpg')).then((b) => dataUrl(b, 'image/jpeg'))

interface BoutiqueCardAssets {
  display: ArrayBuffer
  italic: ArrayBuffer
  label: ArrayBuffer
  portrait: string
}

let cached: BoutiqueCardAssets | null = null

/** Every face and picture the card draws. Rejects when a file is missing, so the route answers 500 and a previewer falls back to
 *  a text card, rather than handing Satori an empty font list. */
export async function loadBoutiqueCardAssets(): Promise<BoutiqueCardAssets> {
  if (cached) return cached
  const [display, italic, label, portrait] = await Promise.all([readDisplay(), readItalic(), readLabel(), readPortrait()])
  cached = { display, italic, label, portrait }
  return cached
}
