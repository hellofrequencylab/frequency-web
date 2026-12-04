// LIVE-3061: a staff reply written from another of the staff member's own mailboxes reaches the contact.
// On 2026-12-03 Daniel answered a forwarded thread from his work domain (his login is a Gmail); the bridge
// refused it in TS and in the SQL RPC, so the contact never got it and the provider kept retrying.
import { readFileSync, readdirSync } from 'node:fs'
const inbound = readFileSync('lib/comms/inbound.ts', 'utf8')
const migs = readdirSync('supabase/migrations').filter((f) => f.endsWith('.sql')).sort()
const last = migs.filter((f) => readFileSync(`supabase/migrations/${f}`, 'utf8').includes('function public.enqueue_conversation_email_intent')).pop()
const sql = last ? readFileSync(`supabase/migrations/${last}`, 'utf8') : ''
const bad = []
if (/parsed\.from !== agent\.email\.toLowerCase\(\)/.test(inbound)) bad.push('the bridge still accepts only the login email as sender')
if (!/isAgentSenderAddress\(/.test(inbound) || !/profile_sender_aliases/.test(inbound)) bad.push('the bridge does not read the agent sender aliases')
if (!/create table if not exists public\.profile_sender_aliases/.test(sql) || !/from public\.profile_sender_aliases x where x\.profile_id=a\.id/.test(sql)) bad.push(`the latest bridge RPC (${last}) does not accept a listed sender alias`)
if (bad.length) { console.error(bad.join('\n')); process.exit(1) }
console.log('ok: bridge replies from an agent\'s listed own mailbox pass in TS and in the RPC')
