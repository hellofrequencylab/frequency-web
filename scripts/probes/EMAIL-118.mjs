#!/usr/bin/env node
// EMAIL-118 (funnel double-check 2026-12-08): FlowWeb import opens each lead's conversation with the internal
// subject "FlowWeb lead: <org>". The personal drip threaded every follow-up under that label, so step 2 went out
// as "Re: FlowWeb lead: <org>" (the send check held 3 already; every other step 2 would hold on resume).
// Fails on the tree before: drip-runner threaded under conv.subject with no guard and stamped no sent subject.
import { readFileSync } from 'node:fs'

const bad = []
const need = (cond, msg) => { if (!cond) bad.push(msg) }
const src = readFileSync('lib/spaces/drip-runner.ts', 'utf8')
need(!/const base = \(conv\.subject \?\? ''\)\.trim\(\) \|\| subject/.test(src), 'follow-ups still thread under the raw conversation subject')
need(/ctx\.thread_subject/.test(src) && /thread_subject:/.test(src), 'the subject actually sent is not stamped on the enrollment for later steps')
need(/function isInternalThreadLabel\(subject: string\): boolean \{\s*return \/\^flowweb lead:\/i\.test\(subject\)/.test(src), 'no guard for the internal "FlowWeb lead:" label')
need(/isInternalThreadLabel\(label\)/.test(src), 'the thread base does not skip the internal label')
need(/from\('comms_conversations'\)[\s\S]{0,400}subject/.test(src), 'the conversation keeps the internal label after the first real send')
if (bad.length) {
  console.error(`EMAIL-118 FAIL (${bad.length}):\n - ${bad.join('\n - ')}`)
  process.exit(1)
}
console.log('EMAIL-118 ok: drip follow-ups thread under the subject the person actually received, never the internal FlowWeb label.')
