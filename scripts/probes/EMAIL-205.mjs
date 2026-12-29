// EMAIL-205: Hold to speak lives in the Email app's Tell Vera box (behind EMAIL_VOICE_DRAFT_ENABLED), so retiring the
// old Email page loses nothing.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const fail = (m) => {
  console.error(`EMAIL-205: ${m}`)
  process.exit(1)
}
const v = read('components/frequency/email/vera-voice.tsx')
if (!/webkitSpeechRecognition/.test(v) || !v.includes("'Hold to speak'")) fail('no Hold to speak in the app')
const ask = read('components/frequency/email/vera-ask.tsx')
if ((ask.match(/<VeraVoice /g) ?? []).length < 2) fail('the Tell Vera box (desk and phone) does not take speech')
if (!read('app/(main)/spaces/[slug]/email/page.tsx').includes("<EmailVoice on={envFlag('EMAIL_VOICE_DRAFT_ENABLED')}>")) fail('not behind its switch on Home')
if (!/^EMAIL_VOICE_DRAFT_ENABLED=$/m.test(read('.env.example'))) fail('EMAIL_VOICE_DRAFT_ENABLED is not in .env.example')
console.log('EMAIL-205: Hold to speak in the Email app')
