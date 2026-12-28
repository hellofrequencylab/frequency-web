#!/usr/bin/env node
// SEC-054: GitHub workflows are hardened against the Aikido workflow findings (owner 2026-12-28: "fix all these
// issues"). Consequence measured on the workflow files themselves:
//  1. no workflow_dispatch input is pasted straight into a shell script (template injection);
//  2. every third-party action (outside actions/ and github/) is pinned to a full commit SHA;
//  3. no workflow grants a write permission at the top level (write lives on the job that needs it);
//  4. a checkout in a job that never pushes does not leave the token in .git/config.
import { readFileSync, readdirSync } from 'node:fs'
const DIR = '.github/workflows'
const fail = []
for (const name of readdirSync(DIR).filter((f) => /\.ya?ml$/.test(f))) {
  const text = readFileSync(`${DIR}/${name}`, 'utf8')
  const lines = text.split('\n')
  // 1. inputs inside run: blocks
  let runIndent = -1
  lines.forEach((line, i) => {
    const indent = line.search(/\S/)
    if (runIndent >= 0 && line.trim() && indent <= runIndent) runIndent = -1
    const m = line.match(/^(\s*)(?:- )?run:\s*(.*)$/)
    if (m) {
      if (/\$\{\{\s*(inputs|github\.event)\./.test(m[2])) fail.push(`${name}:${i + 1} puts an input straight into run:`)
      if (/^[|>]/.test(m[2].trim())) runIndent = m[1].length
      return
    }
    if (runIndent >= 0 && /\$\{\{\s*(inputs|github\.event\.(issue|pull_request|comment|head_commit))\./.test(line)) fail.push(`${name}:${i + 1} puts an input straight into a run: script`)
  })
  // 2. third-party pins
  for (const m of text.matchAll(/uses:\s*([\w.-]+)\/([\w./-]+)@(\S+)/g)) {
    if (m[1] === 'actions' || m[1] === 'github') continue
    if (!/^[0-9a-f]{40}$/.test(m[3])) fail.push(`${name}: ${m[1]}/${m[2]}@${m[3]} is not pinned to a commit SHA`)
  }
  // 3. top-level write permissions
  const top = text.match(/^permissions:\n((?:  .*\n)+)/m)
  if (top && /:\s*write/.test(top[1])) fail.push(`${name}: top-level permissions grant write`)
  if (/^permissions:\s*write-all/m.test(text)) fail.push(`${name}: top-level write-all`)
  // 4. persist-credentials on non-pushing jobs
  const j0 = lines.indexOf('jobs:')
  if (j0 < 0) continue
  const starts = []
  for (let i = j0 + 1; i < lines.length; i++) if (/^  [\w-]+:\s*$/.test(lines[i])) starts.push(i)
  starts.push(lines.length)
  for (let s = 0; s < starts.length - 1; s++) {
    const body = lines.slice(starts[s], starts[s + 1])
    if (body.some((l) => /git push/.test(l))) continue
    body.forEach((l, k) => {
      if (!/- uses: actions\/checkout@/.test(l)) return
      const next = body.slice(k + 1, k + 8).join('\n')
      if (!/persist-credentials:\s*false/.test(next)) fail.push(`${name} job ${lines[starts[s]].trim()}: checkout keeps git credentials`)
    })
  }
}
if (fail.length) { console.error('SEC-054 FAIL\n- ' + fail.join('\n- ')); process.exit(1) }
console.log('SEC-054 ok')
