// LIVE-4870: one image editor everywhere. Fails when the shared editor is missing, when a second cropper
// comes back, or when a main image surface stops offering Edit and crop.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
const editor = read('components/image-edit/image-editor.tsx')
for (const w of ['Rotate left', 'Straighten', 'Brightness', 'Contrast', 'export function ImageEditor']) if (!editor.includes(w)) bad.push(`editor has no ${w}`)
if (existsSync('components/ui/image-cropper.tsx')) bad.push('the old email-only cropper is back')
if (!/import\('@\/components\/image-edit\/image-editor'\)/.test(read('components/loom/loom-picker.tsx')) || !read('components/loom/loom-picker.tsx').includes('data-loom-edit-tile')) bad.push('the Loom picker has no Edit on its photos')
if (!read('components/admin/email-studio/loom/loom-image-popup.tsx').includes('<ImageEditor')) bad.push('the email photo popup does not use the shared editor')
if (!read('app/(main)/admin/library/loom-crop-editor.tsx').includes('<ImageEditor')) bad.push('the Loom drawer does not use the shared editor')
for (const f of [
  'components/ui/image-upload.tsx',
  'components/ui/header-image-field.tsx',
  'components/ui/multi-image-upload.tsx',
  'components/entity-blocks/controls/loom-image-field.tsx',
  'components/entity-blocks/space-canvas/space-image-popup.tsx',
  'components/admin/inline/inline-cover.tsx',
]) if (!read(f).includes('<ImageEditButton')) bad.push(`${f} has no Edit`)
if (bad.length) {
  console.error('LIVE-4870: ' + bad.join(' | '))
  process.exit(1)
}
console.log('LIVE-4870: one shared image editor, in the Loom picker, email, image fields, covers, galleries and the Loom drawer')
