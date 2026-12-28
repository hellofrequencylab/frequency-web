import { readFileSync } from 'node:fs'

// SEC-064: the open-source findings Aikido still listed for frequency-web after SEC-055 are cleared.
// Reads both lockfiles and fails while any package Aikido flagged resolves below its first fixed release.
const floors = {
  'pnpm-lock.yaml': {
    'deepmerge-ts': '9.0.0', 'dom-serializer': '3.1.2', domutils: '4.1.0', 'postal-mime': '4.2.1',
    'pdfjs-dist': '6.3.289', '@napi-rs/canvas-linux-x64-musl': '1.0.7', glob: '15.0.14',
  },
  'mobile/pnpm-lock.yaml': {
    minimatch: '11.0.1', glob: '15.0.14', 'path-scurry': '3.0.2', 'dom-serializer': '3.1.2', domutils: '4.1.0',
  },
}
const cmp = (a, b) => {
  const x = a.split(/[.-]/).map(Number), y = b.split(/[.-]/).map(Number)
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0)
  return 0
}
const bad = []
for (const [file, pkgs] of Object.entries(floors)) {
  const lock = readFileSync(file, 'utf8')
  for (const [name, floor] of Object.entries(pkgs)) {
    const esc = name.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')
    const seen = [...lock.matchAll(new RegExp(`^  '?${esc}@(\\d+\\.\\d+\\.\\d+)[^:']*'?:`, 'gm'))].map((m) => m[1])
    // brace-expansion style majors that never carried the flaw (minimatch 3 under eslint) are a different line.
    for (const v of new Set(seen)) if (cmp(v, floor) < 0 && !(name === 'minimatch' && v.startsWith('3.'))) bad.push(`${file}: ${name}@${v} < ${floor}`)
  }
}
// The pdf-parse wrapper keeps working on pdfjs-dist 6 only through its cleanup patch.
const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
if (!pkg.pnpm?.patchedDependencies?.['pdf-parse@2.4.5']) bad.push('pdf-parse@2.4.5 cleanup patch missing (destroy() breaks on pdfjs-dist 6)')
if (bad.length) {
  console.error(`SEC-064 FAIL\n${bad.join('\n')}`)
  process.exit(1)
}
console.log('SEC-064 PASS: no lockfile resolves a package Aikido flagged below its fixed release; pdf-parse cleanup patch present.')
