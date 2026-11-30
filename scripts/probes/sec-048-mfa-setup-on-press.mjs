// SEC-048: staff two-step setup creates the authenticator from the person's button press, never while
// /sign-in renders, and gives each one a name no other setup can share. Fails on 2026-11-30 main, where
// app/sign-in/page.tsx enrolled on render with a to-the-second name and sent the loser of a clash to /feed.
import { existsSync, readFileSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
const page = read('app/sign-in/page.tsx')
const actions = read('app/sign-in/mfa-actions.ts')
const flow = read('app/sign-in/mfa-setup.tsx')
const policy = read('lib/auth/mfa-policy.ts')

if (/mfa\.enroll\(/.test(page)) bad.push('/sign-in creates an authenticator while it renders')
if (!/export async function startMfaEnrollment[\s\S]*?friendlyName: mfaFriendlyName\(\)/.test(actions)) bad.push('the setup action does not name each authenticator uniquely')
if (!/export function mfaFriendlyName[\s\S]*?randomUUID\(\)/.test(policy)) bad.push('the authenticator name is not random')
if (!/useActionState[\s\S]*?startMfaEnrollment/.test(flow)) bad.push('setup is not started by a button press')
if (/redirect\([^)]*\/feed/.test(actions.split('export async function startMfaEnrollment')[1]?.split('\nexport ')[0]?.replace(/if \(!\(await isStaffAccount\(\)\)\) redirect\('\/feed'\)/, '') ?? '')) {
  bad.push('a failed setup still sends staff to /feed')
}

if (bad.length) {
  console.error('SEC-048: ' + bad.join('; '))
  process.exit(1)
}
console.log('SEC-048: setup starts from a button press with a unique authenticator name; nothing is created on render')
