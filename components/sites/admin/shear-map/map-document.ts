import 'server-only'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createHash } from 'node:crypto'

// Access is checked in /admin/[view] before importing the server component.
// Follow the Build library map's document assembly. Keep the inventory and
// operational model out of public/, guest HTML and the visitor JS bundle.
// Only the existing private website overview stores the data. Its Markdown stays
// human-readable above the map block. Reject changes to its structured data
// until reviewed since the planner renders rich labels and source links.
const reviewed = '539f2c4d9d44d31527032bb935b8c67f1213f4c913e7808a136db4da8293a408'
export async function mapDocument(overview: string, tokens: string) {
  const encoded = overview.match(/^```json collective-map-v1\r?\n([^\n\r]+)\r?\n```\s*$/m)?.[1]
  if (!encoded || createHash('sha256').update(encoded).digest('hex') !== reviewed) return null
  return renderMapDocument(encoded, tokens)
}

export async function renderMapDocument(encoded: string, tokens: string) {
  const root = join(process.cwd(), 'components/sites/admin/shear-map')
  const [doc, css, engine] = await Promise.all([
    readFile(join(root, 'document.html'), 'utf8'),
    readFile(join(root, 'map.css'), 'utf8'),
    readFile(join(root, 'map.js'), 'utf8'),
  ])
  const parts: Record<string, string> = {
    DATA: encoded.replaceAll('<', '\\u003c'),
    STYLE: tokens + '\n' + css,
    ENGINE: engine,
  }
  return doc.replace(/@@(DATA|STYLE|ENGINE)/g, (_, key: string) => parts[key]!)
}
