#!/usr/bin/env node
// SCAN-1554: the CodeQL scan leaves test files out (they never ship), so it stops being the slowest PR check,
// while shipped code and scripts/ stay scanned with the same query suite.
import { existsSync, readFileSync } from 'node:fs'

const path = '.github/workflows/codeql.yml'
if (!existsSync(path)) process.exit(79)
const wf = readFileSync(path, 'utf8')
const ignore = wf.split('paths-ignore:')[1]?.split('- name: Analyze')[0] ?? ''
const entries = [...ignore.matchAll(/^\s+- '?([^'\n]+?)'?\s*$/gm)].map(m => m[1])
const bad = []
for (const want of ['test', '**/*.test.ts', '**/*.test.tsx', '**/*.spec.ts']) {
  if (!entries.includes(want)) bad.push(`paths-ignore does not leave out ${want}`)
}
for (const kept of ['app', 'lib', 'components', 'scripts', 'supabase', 'proxy.ts']) {
  if (entries.some(e => e === kept || e.startsWith(`${kept}/`))) bad.push(`paths-ignore drops shipped code: ${kept}`)
}
if (!/queries: security-and-quality/.test(wf)) bad.push('the query suite is no longer security-and-quality')
if (!/pull_request:\n\s+branches: \[main\]/.test(wf)) bad.push('CodeQL no longer scans pull requests')
if (bad.length) {
  console.error(bad.join('\n'))
  process.exit(1)
}
console.log('SCAN-1554: CodeQL scans shipped code with security-and-quality and leaves test files out')
