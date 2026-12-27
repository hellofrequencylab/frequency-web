// EMAIL-161: voice to draft (plan 5.3, "Hold the mic in Tell Vera and speak the email"). Fails when the Tell Vera
// box has no Hold to speak behind its switch.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
const voice = read('components/spaces/email/voice-input.tsx')
if (!/webkitSpeechRecognition/.test(voice) || !voice.includes('Hold to speak')) bad.push('no Hold to speak input')
if (!/<VoiceInput/.test(read('components/spaces/email/vera-ask-box.tsx'))) bad.push('the Tell Vera box does not take speech')
if (!/voice=\{envFlag\('EMAIL_VOICE_DRAFT_ENABLED'\)\}/.test(read('app/(main)/spaces/[slug]/settings/email/page.tsx'))) bad.push('not behind its switch')
if (!/^EMAIL_VOICE_DRAFT_ENABLED=$/m.test(read('.env.example'))) bad.push('EMAIL_VOICE_DRAFT_ENABLED is not in .env.example')
if (bad.length) {
  console.error('EMAIL-161: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-161: hold to speak into the Tell Vera box, behind its switch')
