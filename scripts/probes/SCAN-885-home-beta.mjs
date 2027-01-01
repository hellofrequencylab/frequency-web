// SCAN-885: the Frequency home announces the beta and its doors lead to the one beta entry.
// Re-pinned 2026-12-02 (LIVE-2753, owner decision card 18:55Z "Yes, update the pins"): the strip-down
// cut the beta band, the per-chapter Acts rows and the fold's third line, so this keeps the consequences
// that still hold: the hero beta pill, the one beta end date, the Join the beta door on the people path,
// the dock and the people hero, the host path to the wizard, and no feature CTA pointing past /join.
import { readFileSync } from 'node:fs'
const b = readFileSync('components/frequency/site/pages/home/frequency-home.tsx', 'utf8')
const dates = readFileSync('lib/core/launch-dates.ts', 'utf8')
const bad = []
if (!b.includes('className="beta-pill"')) bad.push('no beta pill in the hero')
if (!/\bconst\s+BETA_UNTIL\s*=\s*`\$\{BETA_ENDS_DAY_LABEL\}, 2027`/.test(b) || !/BETA_ENDS_DAY_LABEL\s*=\s*['"]January 31['"]/.test(dates)) bad.push('Home does not read the one beta end date')
if (!b.includes("BETA_CTA = 'Join the beta'")) bad.push('no Join the beta CTA')
if (!/<Link className="pd l" href=\{SITE\.join\}/.test(b) || !/<Link className="pd r" href=\{SITE\.createSpace\}/.test(b)) bad.push('path doors do not lead to /join and the wizard')
if (!/<div className="dock">[\s\S]*href=\{SITE\.join\}/.test(b)) bad.push('dock has no beta button')
if (!/className="btn fq-iri-btn p-only" href=\{SITE\.join\}>\s*\{guestCta\}/.test(b) || !b.includes("const guestCta = beta ? BETA_CTA : 'Join free'")) bad.push('people hero must switch from the beta invitation to Join free')
if (/href=\{SITE\.(people|spaces)\}>/.test(b)) bad.push('a feature CTA still points past /join')
if (!b.includes('Come back if it feels right.')) bad.push('approved invitation copy missing')
if (bad.length) { console.error('SCAN-885: ' + bad.join('; ')); process.exit(1) }
console.log('SCAN-885: home beta pill, one beta date and the beta doors hold')
