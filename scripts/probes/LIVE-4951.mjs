// LIVE-4951: texting can ride Sent (sent.dm: SMS, WhatsApp, RCS) instead of Twilio, behind SMS_SENT_ENABLED (off).
// The switch swaps the provider in isSmsProvisioned (Sent key for the Messaging Service, registration still required),
// sendRawSms hands the send to Sent with one channel and an idempotency key, WhatsApp sits behind its own switch, and a
// signed Sent webhook writes the global STOP and lifts it on START.
import { readFileSync, existsSync } from 'node:fs'

const read = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : '')
const code = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const fail = []
const sms = code(read('lib/comms/sms.ts'))
const send = code(read('lib/comms/sms-send.ts'))
const sent = code(read('lib/comms/sent.ts'))
const hook = code(read('app/api/webhooks/sent/route.ts'))
const verify = code(read('lib/webhook-verify.ts'))
const env = read('.env.example')

if (!/envFlag\('SMS_SENT_ENABLED'\) \? 'sent' : 'twilio'/.test(sms)) fail.push('sms.ts does not pick Sent only when SMS_SENT_ENABLED is on')
if (!/process\.env\.SENT_API_KEY/.test(sms) || !/smsSenderRegistration\(\) !== null &&\s*isSmsProviderWired\(\)/.test(sms)) fail.push('isSmsProvisioned does not require the registration plus the chosen provider')
if (!/smsProvider\(\) === 'sent'[\s\S]{0,300}sendViaSent\(/.test(send)) fail.push('sendRawSms does not hand a Sent send to sendViaSent')
if (!/idempotencyKey: randomUUID\(\)/.test(send)) fail.push('an outbox SMS job carries no idempotency key, so a retry could text twice')
if (!/https:\/\/api\.sent\.dm\/v3\/messages/.test(sent) || !/'x-api-key': apiKey/.test(sent)) fail.push('sent.ts does not POST to Sent with the API key header')
if (!/envFlag\('SENT_WHATSAPP_ENABLED'\) \? \['sent'\] : \['sms'\]/.test(sent)) fail.push('WhatsApp is not behind its own switch with a single channel')
if (!/export function verifySentSignature\(/.test(verify) || !/isFreshTimestamp\(timestamp/.test(verify)) fail.push('no Standard Webhooks check with a replay window for Sent')
if (!/!secret \|\|\s*!verifySentSignature\(/.test(hook)) fail.push('the Sent webhook does not refuse unsigned requests')
if (!/'contact\.opt_out'[\s\S]{0,200}stop\(phone\)/.test(hook) || !/recordGlobalStop\(/.test(hook)) fail.push('a Sent opt-out does not write the global STOP')
if (!/recordSmsRestart\(/.test(hook)) fail.push('START on Sent does not lift the stop')
for (const k of ['SMS_SENT_ENABLED=', 'SENT_API_KEY=', 'SENT_WEBHOOK_SECRET=', 'SENT_WHATSAPP_ENABLED=']) {
  if (!env.includes(`\n${k}\n`)) fail.push(`.env.example does not list ${k} blank`)
}

if (fail.length) {
  console.error(`LIVE-4951 FAIL:\n - ${fail.join('\n - ')}`)
  process.exit(1)
}
console.log('LIVE-4951 ok: texting can ride Sent behind SMS_SENT_ENABLED, WhatsApp behind its own switch, STOP honoured')
