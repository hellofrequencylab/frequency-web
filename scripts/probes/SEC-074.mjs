// SEC-074: no workflow job that pushes leaves the GITHUB_TOKEN in .git/config.
// Every actions/checkout in e2e-manual.yml and maplibre-worker.yml sets persist-credentials: false,
// and each step that pulls or pushes points origin at a token URL itself.
import { readFileSync } from 'node:fs'

const problems = []
for (const f of ['.github/workflows/e2e-manual.yml', '.github/workflows/maplibre-worker.yml']) {
  const lines = readFileSync(f, 'utf8').split('\n')
  lines.forEach((l, i) => {
    if (!/uses: actions\/checkout@/.test(l)) return
    const block = []
    for (let j = i + 1; j < lines.length && !/^\s*- /.test(lines[j]); j++) block.push(lines[j])
    if (!block.some((b) => /persist-credentials:\s*false/.test(b))) problems.push(`${f}:${i + 1} checkout keeps the token in .git/config`)
  })
  const text = lines.join('\n')
  const pushes = (text.match(/^\s+git push origin/gm) || []).length
  const seturls = (text.match(/git remote set-url origin "https:\/\/x-access-token:\$\{GH_TOKEN\}@/g) || []).length
  if (seturls < pushes) problems.push(`${f}: ${pushes} push step(s) but ${seturls} hand the token to git`)
}
if (problems.length) {
  console.error(problems.join('\n'))
  process.exit(1)
}
console.log('SEC-074 ok')
