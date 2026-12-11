#!/usr/bin/env node
// LIVE-3516 (owner 2026-12-11, user flow fix 7): the two host builders point at each other on their first step, so a host
// lands on the right first job whichever door they came through. Fails on the tree before: the home Host button opened
// Create a Space while the group posts (the converting channel) opened Post Your Event, and neither said the other existed.
import { readFileSync } from 'node:fs'
const read = (p) => readFileSync(p, 'utf8')
const dir = 'components/frequency/site/pages/feature-builder/'
const bad = []
const studio = read(dir + 'feature-studio.tsx')
if (!/copy\.altDoor && phase === 'build' && step === 0/.test(studio)) bad.push('the builder does not offer the other first job on its first step')
if (!/altDoor: \{[^}]*href: '\/post-your-event'/.test(read(dir + 'create-a-space-studio.tsx'))) bad.push('Create a Space does not point at Post Your Event')
if (!/altDoor: \{[^}]*href: '\/create-a-space'/.test(read(dir + 'post-your-event-studio.tsx'))) bad.push('Post Your Event does not point at Create a Space')
if (!/\.fb-alt-door\{/.test(read(dir + 'feature-studio.css'))) bad.push('the line has no style')
if (bad.length) { console.error(`LIVE-3516 FAIL:\n - ${bad.join('\n - ')}`); process.exit(1) }
console.log('LIVE-3516 ok: each host builder offers the other first job on its first step.')
