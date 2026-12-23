// SCAN-1659: the contrast spots the 2026-12-22 production axe pass found under the core theme (split out
// of SCAN-1657): the Space join card eyebrow (.fqs-join .fqs-card-k) and the Discover practice pills
// (.feats > i). Fails until the join card eyebrow reads the body ink rather than the muted one; the
// pills need a rendered axe re-check (SCAN-1032) before this row closes.
import { readFileSync } from 'node:fs'
const css = readFileSync('app/themes/frequency/space-page.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
if (!/\.fqs-join\s*>?\s*\.fqs-card-k\{[^}]*color:var\(--fq-text-(body|strong)\)/.test(css)) {
  console.error('space-page.css: the join card eyebrow still uses the muted ink (axe color-contrast)')
  process.exit(1)
}
console.log('SCAN-1659 ok: the join card eyebrow reads the body ink')
