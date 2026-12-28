#!/usr/bin/env node
// SEC-078: only an approved practice can be public, whichever path writes the flag. Aikido retest
// 2026-12-28 after SEC-060: setPracticeVisibilityAction published any practice, and reviewContent's
// reject left is_public as it was. Consequence measured: the shared service writes is_public: true only
// on a row whose status is approved, a reject and any non-approved status write is_public false, and a
// draft or pending practice is never born public.
import { readFileSync } from 'node:fs'
const svc = readFileSync('lib/practices.ts', 'utf8')
const review = readFileSync('app/(main)/library/actions.ts', 'utf8')
const fails = []
const flags = svc.slice(svc.indexOf('export async function setPracticeFlags'), svc.indexOf('export async function setPracticeReward'))
if (!/is_public === true\)[\s\S]{0,300}\.eq\('status', 'approved'\)/.test(flags)) fails.push('setPracticeFlags makes a practice public without requiring status approved')
if (!/update\(\{ \.\.\.review, is_public: approved \}\)/.test(review)) fails.push('rejecting a practice in reviewContent leaves it public')
if (!/status === 'approved' \? \{ status \} : \{ status, is_public: false \}/.test(svc)) fails.push('setPracticeStatus can leave a non-approved practice public')
if (!/\(input\.isPublic \?\? true\) && \(!input\.status \|\| input\.status === 'approved'\)/.test(svc)) fails.push('createPractice can create a draft or pending practice public')
if (fails.length) { for (const f of fails) console.error('SEC-078: ' + f); process.exit(1) }
console.log('SEC-078 ok')
