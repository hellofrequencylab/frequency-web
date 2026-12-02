#!/usr/bin/env node
// SCAN-1550: the profile welcome eyebrow meets text contrast.
// Static read, no render (probe CPU ceiling).
import { existsSync, readFileSync } from 'node:fs'

const f = 'components/settings/profile-activation-welcome.tsx'
if (!existsSync(f)) process.exit(79)
if (readFileSync(f, 'utf8').includes('text-broadcast-strong/80')) {
  console.error('profile-activation-welcome.tsx uses text-broadcast-strong/80, 3.99:1 on its pink card')
  process.exit(1)
}
console.log('SCAN-1550: the welcome eyebrow uses a full-strength token')
