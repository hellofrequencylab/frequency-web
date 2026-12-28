// EMAIL-184: an opened draft shows its subject once. The page h1 beside the back link is screen-reader only;
// the designer's header is the visible title (screen D3).
import { readFileSync, existsSync } from 'node:fs'
const p = 'components/admin/email-studio/workspace.tsx'
const ws = existsSync(p) ? readFileSync(p, 'utf8') : ''
const block = ws.match(/designerOwnsPage && backHref \? \([\s\S]{0,900}?\) : arrangement/)?.[0] ?? ''
if (!/<h1 className="sr-only">/.test(block) || /statusWords\(/.test(block)) {
  console.error('EMAIL-184: the opened draft still shows a second visible title')
  process.exit(1)
}
console.log('EMAIL-184: the opened draft shows its subject once')
