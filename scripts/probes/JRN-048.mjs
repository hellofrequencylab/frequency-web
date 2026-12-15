// JRN-048 (owner 2026-12-15, asked Attended or Certified for a finished Journey's certificate: "Certified").
// Finishing every required step of a Journey whose host turned the certificate on issues a real Certified
// credential (public at /credentials/<id>), and the Focus milestone says Certified and links to it.
// Review-certified courses (the Community Book) and editors never get one this way.
// Fails when the finish stops issuing it, the milestone stops saying Certified, or the guards go.
import fs from 'node:fs'

const read = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '')
const fail = (m) => { console.error(`JRN-048: ${m}`); process.exit(1) }

const cred = read('lib/courses/credentials.ts')
if (!/export async function issueCertifiedOnFinish\(/.test(cred) || !/level: 'certified'/.test(cred)) fail('there is no Certified-on-finish issue.')

const action = read('app/(main)/journeys/[slug]/learn/actions.ts')
const gate = /if \(events\.some\(\(e\) => e\.kind === 'journey_complete'\) && loaded\.plan\.certificate_enabled && !editor && !offersCertified\(slug\)\)/
if (!gate.test(action)) fail('the finish does not issue Certified behind the certificate switch, the editor guard and the review guard.')
if (!/credentialId = await issueCertifiedOnFinish\(planId, caller\.id\)/.test(action)) fail('the finish does not issue the credential.')

const mile = read('components/journey/v3/focus/milestone.tsx')
if (!/'Certificate · Certified'/.test(mile)) fail('the certificate does not say Certified.')
if (!/\/credentials\/\$\{milestone\.credentialId\}/.test(mile) || !/Share certificate/.test(mile)) fail('the milestone does not link to the credential.')
if (/Certificate · Attended/.test(mile)) fail('the certificate still says Attended.')

const focus = read('components/journey/v3/focus/focus-player.tsx')
if (!/credentialId: res\.data\.credentialId/.test(focus)) fail('Focus drops the issued credential.')
console.log('JRN-048: ok')
