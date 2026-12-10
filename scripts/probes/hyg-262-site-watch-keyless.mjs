// HYG-262: Site Watch's first run (2026-12-10) could not read GA4 or Search Console (no key in production) and
// emailed nobody (it asked for web_role admin; the team is janitor). Reads the wiring: a keyless federation path
// for the reporting account, every Google call going through it, and staff recipients that include janitor.
import { readFileSync } from 'node:fs'
const google = readFileSync('lib/site-watch/google.ts', 'utf8')
const run = readFileSync('lib/site-watch/run.ts', 'utf8')
const bad = []
if (!/serviceAccounts\/\$\{encodeURIComponent\(sa\)\}:generateAccessToken/.test(google)) bad.push('no keyless generateAccessToken path')
if (!/GCP_WORKLOAD_IDENTITY_PROVIDER/.test(google)) bad.push('keyless path does not read the federation provider')
if (/getGoogleReportingAccessToken\(\{ scope: (GA|GSC)_SCOPE \}\)/.test(google)) bad.push('a Google call skips the keyless fallback')
if (!/\.in\('web_role', \['admin', 'janitor'\]\)/.test(run)) bad.push('digest recipients leave out janitor staff')
if (bad.length) { console.error('HYG-262 FAIL:\n- ' + bad.join('\n- ')); process.exit(1) }
console.log('HYG-262 ok: Site Watch signs in to Google without a key and emails the whole staff team')
