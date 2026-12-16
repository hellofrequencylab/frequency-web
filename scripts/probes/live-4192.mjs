// LIVE-4192: the email "Choose a photo" popup takes photos by drag and drop (owner 2026-12-16: "We need a drag
// and drop image uploaded for the email images"). Consequence measured, from the tree:
//   1. the dialog card is a drop target (dragenter/over/leave/drop) that reacts only to real file drags;
//   2. a drop runs the SAME path as the Upload button (onFiles), so the HEIC/size/server gates hold;
//   3. a visible drop overlay while dragging, and a multi-file progress bar announced in a live region;
//   4. the Upload button (file input, multiple) is still there for keyboard users;
//   5. a jsdom test exercises the overlay, an ordered multi-file drop and a non-file drag.
import { existsSync, readFileSync } from 'node:fs'

const fail = []
const src = readFileSync('components/admin/email-studio/loom/loom-image-popup.tsx', 'utf8')

if (!/onDragEnter=\{onDragEnter\}/.test(src) || !/onDragOver=\{onDragOver\}/.test(src) || !/onDrop=\{onDrop\}/.test(src)) fail.push('the dialog card is not a drop target')
if (!/includes\('Files'\)/.test(src)) fail.push('drops are not limited to real file drags')
if (!/void onFiles\(Array\.from\(e\.dataTransfer\.files\)\)/.test(src)) fail.push('a drop does not run the Upload button path')
if (!/Drop photos to upload/.test(src)) fail.push('no drop overlay')
if (!/role="progressbar"/.test(src) || !/aria-live="polite"/.test(src)) fail.push('no announced upload progress')
if (!/type="file"[\s\S]{0,80}multiple/.test(src)) fail.push('the Upload button lost its multi-file input')
if (!existsSync('components/admin/email-studio/loom/loom-image-popup.test.tsx')) fail.push('no drag and drop test')

if (fail.length) {
  console.error(`LIVE-4192 FAIL\n- ${fail.join('\n- ')}`)
  process.exit(1)
}
console.log('ok: email photo popup takes dropped photos through the Upload path, with overlay and progress')
