import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { performance } from 'node:perf_hooks'

// Commands are separate data arguments, never interpolated into this script.
// Complex commands have independent no-exec parsers. The explicit -- keeps even a
// leading dash in the command string from becoming a shell option. Return one
// NUL-delimited diagnostic and status pair per command, preserving multiline error messages.
const parseLanes = String.raw`
umask 077
prefix=$1
width=$2
shift 2
lane=0
while [ "$lane" -lt "$width" ]; do
  (
    shift "$lane"
    while [ "$#" -gt 0 ]; do
      sh -n -c -- "$1" 2>&1
      printf '\000%s\000' "$?" || exit 1
      if [ "$#" -le "$width" ]; then break; fi
      shift "$width"
    done
  ) </dev/null > "$prefix.$lane" &
  lane=$((lane + 1))
done
wait
`

const batchBytes = 96 * 1024
const missing = 'shell parser produced no verdict'
const interrupted = 'shell parser did not finish'
const verdict = (status, text) => status === 0 ? null : text.trim().split('\n')[0] || `shell parser exited ${status}`

// Only a complete, single-line Node invocation made up of literal words
// may share a parser. No expansions, redirects, continuations, comments,
// here-docs or operators can escape into another command. The original
// text of EVERY line is still parsed by sh -n. No syntax verdict is reused.
const literalNode = /^node(?: [A-Za-z0-9_./=-]+)+(?: (?:'[^'\r\n]*'|"(?:[^"$\x60\\\r\n]|\\[!-~]|\$(?=\/))*"))?$/

// Fork parsers from small shell workers, avoiding per-byte reads and scratch
// rewrites. Keep the same eight lanes and one deadline for the entire pass.
export function parseShellCommands(commands) {
  const errors = new Map(commands.map(command => [command, missing]))
  if (!errors.size) return errors
  const root = mkdtempSync(join(tmpdir(), 'frequency-shell-parse-'))
  const deadline = performance.now() + 120_000
  let batch = [], bytes = 0, sequence = 0
  let literals = [], literalBytes = 0
  function parseLiterals() {
    if (!literals.length) return
    const timeout = Math.ceil(deadline - performance.now())
    const parsed = timeout > 0 && spawnSync('sh', ['-n', '-c', '--', literals.join('\n')], { timeout })
    if (!parsed || parsed.error || parsed.signal || parsed.status == null) {
      for (const command of literals) errors.set(command, interrupted)
    } else if (parsed.status === 0) {
      for (const command of literals) errors.set(command, null)
    } else {
      // Never infer which line failed. Recover exact per-command diagnostics
      // using the ordinary isolated parsers under the original deadline.
      parseBatch()
      batch = literals
      parseBatch()
      if (literals.every(command => errors.get(command) === null)) {
        for (const command of literals) errors.set(command, interrupted)
      }
    }
    literals = []
    literalBytes = 0
  }
  function parseBatch() {
    if (!batch.length) return
    const width = Math.min(8, batch.length)
    const prefix = join(root, String(sequence++))
    const timeout = Math.ceil(deadline - performance.now())
    const parsed = timeout > 0 && spawnSync('sh',
      ['-c', parseLanes, 'frequency-shell-parse', prefix, String(width), ...batch], { timeout })
    if (!parsed || parsed.error || parsed.signal || parsed.status !== 0) {
      for (const command of batch) errors.set(command, interrupted)
    } else {
      for (let lane = 0; lane < width; lane++) {
        let records
        try { records = readFileSync(`${prefix}.${lane}`, 'utf8').split('\0') } catch { continue }
        // A truncated or shifted lane cannot credit a different command.
        if (records.pop() !== '' || records.length !== 2 * Math.ceil((batch.length - lane) / width)) continue
        for (let index = 0; index < records.length; index += 2) {
          const status = records[index + 1]
          if (!/^\d+$/.test(status)) continue
          errors.set(batch[(index / 2) * width + lane], verdict(Number(status), records[index]))
        }
      }
    }
    batch = []
    bytes = 0
  }
  try {
    for (const command of errors.keys()) {
      if (command.includes('\0')) {
        errors.set(command, 'shell command contains a NUL byte')
        continue
      }
      const size = Buffer.byteLength(command) + 16
      if (size <= batchBytes && literalNode.test(command)) {
        if (literalBytes + size > batchBytes) parseLiterals()
        literals.push(command)
        literalBytes += size
        continue
      }
      if (bytes + size > batchBytes) parseBatch()
      if (size > batchBytes) {
        // An unusually long command may exceed the OS limit on a single
        // argument. Give the same no-exec parser the complete text on stdin.
        const timeout = Math.ceil(deadline - performance.now())
        const parsed = timeout > 0 && spawnSync('sh', ['-n'], { input: command, encoding: 'utf8', timeout })
        errors.set(command, !parsed || parsed.error || parsed.signal || parsed.status == null
          ? interrupted : verdict(parsed.status, parsed.stderr))
      } else {
        batch.push(command)
        bytes += size
      }
    }
    parseLiterals()
    parseBatch()
    return errors
  } finally { rmSync(root, { recursive: true, force: true }) }
}
