#!/usr/bin/env node
// SCAN-1441: member Settings is five tabs with one place to edit your profile, and the avatar menu
// carries one Settings row (owner 2026-12-01: "5 tabs as proposed").
//
// Fails when a sixth tab comes back, when a tab is renamed away from the approved set, when the
// Account tab grows its own name/bio form again (the profile editor is the one place), when a merged
// tab's old deep link stops landing, or when the avatar menu regains a second door to /settings.
import { readFileSync, existsSync } from 'node:fs'

const fails = []
const body = readFileSync('components/frequency/members/settings/settings-body.tsx', 'utf8')
const labels = [...body.matchAll(/^\s{6}label: '([^']+)',$/gm)].map((m) => m[1])
const want = ['Account', 'Notifications', 'Privacy', 'Plan and billing', 'Preferences']
if (JSON.stringify(labels) !== JSON.stringify(want)) fails.push(`tabs are ${JSON.stringify(labels)}, want ${JSON.stringify(want)}`)

// Every anchor written before the merge still names a pane.
const anchors = new Set([...body.matchAll(/^\s{6}key: '([^']+)',$/gm)].map((m) => m[1]))
for (const m of body.matchAll(/anchors: \[([^\]]*)\]/g)) for (const a of m[1].matchAll(/'([^']+)'/g)) anchors.add(a[1])
for (const old of ['account', 'profile', 'notifications', 'connections', 'location', 'feed', 'plan', 'billing', 'memberships', 'payouts', 'appearance', 'install']) {
  if (!anchors.has(old)) fails.push(`#${old} no longer lands on a tab`)
}

if (existsSync('components/frequency/members/settings/account-form.tsx')) fails.push('the Account tab has its own profile form again')
const panes = readFileSync('components/frequency/members/settings/connection-panes.tsx', 'utf8')
if (/updateProfile/.test(panes)) fails.push('a Settings pane saves the profile; /settings/profile is the one editor')

const nav = readFileSync('components/frequency/members/shell/nav.ts', 'utf8')
const menu = nav.slice(nav.indexOf('export const FQ_ACCOUNT_MENU'), nav.indexOf('export const FQ_ABOUT_LINKS'))
const doors = [...menu.matchAll(/href: '(\/settings[^']*)'/g)].map((m) => m[1])
if (doors.length !== 1 || doors[0] !== '/settings') fails.push(`avatar menu doors into Settings: ${JSON.stringify(doors)}, want ["/settings"]`)

if (fails.length) {
  console.error('SCAN-1441 FAIL\n- ' + fails.join('\n- '))
  process.exit(1)
}
console.log('SCAN-1441 ok: five Settings tabs, one profile editor, one avatar menu door')
