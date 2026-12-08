#!/usr/bin/env node
// EMAIL-115 (owner 2026-12-08): the Workspace's Google org blocks service-account key files
// (iam.managed.disableServiceAccountKeyCreation), so the Gmail sender must sign in with no key: the
// deployment's Vercel OIDC token is exchanged at Google STS and the IAM Credentials API signs the delegation
// JWT as the service account. Fails on the tree before: the only credential was GMAIL_SA_PRIVATE_KEY.
import { readFileSync } from 'node:fs'

const bad = []
const need = (cond, msg) => { if (!cond) bad.push(msg) }
const api = readFileSync('lib/comms/gmail-api.ts', 'utf8')
need(api.includes("envStringOrNull('GCP_WORKLOAD_IDENTITY_PROVIDER')"), 'the sender does not read GCP_WORKLOAD_IDENTITY_PROVIDER')
need(api.includes('https://sts.googleapis.com/v1/token') && api.includes('urn:ietf:params:oauth:grant-type:token-exchange'), 'no STS token exchange')
need(/iamcredentials\.googleapis\.com\/v1\/projects\/-\/serviceAccounts\/\$\{[^}]+\}:signJwt/.test(api), 'no IAM Credentials signJwt')
need(api.includes("Symbol.for('@vercel/request-context')") && api.includes("'x-vercel-oidc-token'") && api.includes('VERCEL_OIDC_TOKEN'), 'the Vercel OIDC token is not read from the request or the env')
need(/mode: 'federated'/.test(api) && /creds\.mode === 'key'/.test(api), 'keyless and key modes are not both handled')
need(/sub: mailbox/.test(api), 'the delegation no longer acts as the inbox')
need(/^GCP_WORKLOAD_IDENTITY_PROVIDER=$/m.test(readFileSync('.env.example', 'utf8')), 'GCP_WORKLOAD_IDENTITY_PROVIDER is not listed blank')
need(/GCP_WORKLOAD_IDENTITY_PROVIDER/.test(readFileSync('docs/RUNBOOKS.md', 'utf8')), 'the runbook gate does not name the keyless provider')
if (bad.length) {
  console.error(`EMAIL-115 FAIL (${bad.length}):\n - ${bad.join('\n - ')}`)
  process.exit(1)
}
console.log('EMAIL-115 ok: the Gmail sender signs in to Google keyless through Vercel OIDC and workload identity federation.')
