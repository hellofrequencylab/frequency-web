import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

// THE SHEAR SHARE CARD'S FILES (LIVE-3876). The theme's display face (Playfair 2.0, light roman and italic), its label face
// (Mona Sans medium), the ink wreath and the golden-hour portrait, all committed under public/ and read from disk, never fetched.
// Each read is a LITERAL path so @vercel/nft ships exactly these five files to the one route that opens them and globs nothing
// (lib/og/local-image.ts explains the 612 MB lesson). Memoised once every read succeeds.

const detach = (buf: Buffer): ArrayBuffer => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer
const dataUrl = (buf: Buffer, type: string) => `data:${type};base64,${buf.toString('base64')}`

const readDisplay = () => readFile(join(process.cwd(), 'public/fonts', 'Playfair-Light.woff')).then(detach)
const readItalic = () => readFile(join(process.cwd(), 'public/fonts', 'Playfair-LightItalic.woff')).then(detach)
const readLabel = () => readFile(join(process.cwd(), 'public/fonts', 'MonaSans-Medium.woff')).then(detach)
const readMark = () => readFile(join(process.cwd(), 'public/sites/shear/logo', 'shear-karma-mark-ink.png')).then((b) => dataUrl(b, 'image/png'))
const readPortrait = () => readFile(join(process.cwd(), 'public/sites/shear/og', 'portrait.jpg')).then((b) => dataUrl(b, 'image/jpeg'))

interface ShearCardAssets {
  display: ArrayBuffer
  italic: ArrayBuffer
  label: ArrayBuffer
  mark: string
  portrait: string
}

let cached: ShearCardAssets | null = null

/** Every face and picture the card draws. Rejects when a file is missing, so the route answers 500 and a previewer falls back to
 *  a text card, rather than handing Satori an empty font list. */
export async function loadShearCardAssets(): Promise<ShearCardAssets> {
  if (cached) return cached
  const [display, italic, label, mark, portrait] = await Promise.all([readDisplay(), readItalic(), readLabel(), readMark(), readPortrait()])
  cached = { display, italic, label, mark, portrait }
  return cached
}
