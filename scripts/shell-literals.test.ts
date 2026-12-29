import { expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import { parseShellCommands } from './lib/shell-parse.mjs'

it('matches independent no-execute diagnostics across literal batch boundaries', () => {
  const lines = [
    'node scripts/foo.mjs --check',
    "node -e 'console.log(42)'", 'node -e "if(!/\\d+$/g.test(x))process.exit(1)"',
    "node -e '", "'", 'node -e "one\\', 'two"', 'node -e "open $(",', 'node -e "\x60"',
    "node -e 'line\nbreak'", 'node -e "a\\"b"', 'node -e "a\\\\b"', 'node -e "a\\\nb"',
    'node -e "x" &&', 'node -e "a" || node -e "b"', 'node scripts/test.mjs <<EOF\nfoo\nEOF',
    "node -e '" + 'a'.repeat(62000) + "'", 'node -e "' + 'b'.repeat(58000) + '"',
    'node -e "echo $HOME"', 'node -e "a" |', 'node --flag', "node -e 'console.log(42)'",
  ]
  const parsed = parseShellCommands(lines)
  expect([...parsed.keys()]).toEqual([...new Set(lines)])
  for (const line of lines) {
    const single = spawnSync('sh', ['-n', '-c', '--', line], { encoding: 'utf8' })
    expect(single.error).toBeUndefined()
    expect(single.signal).toBeNull()
    expect(parsed.get(line)).toEqual(single.status === 0 ? null : single.stderr.trim().split('\n')[0])
  }
})
