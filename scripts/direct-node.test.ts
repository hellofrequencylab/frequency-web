import { expect, it } from 'vitest'
import { directNodeArgs } from './lib/direct-node.mjs'

it.skipIf(process.platform === 'win32')('preserves literal Node script paths and quoted programs exactly', () => {
  expect(directNodeArgs('node scripts/check-example.mjs')).toEqual(['scripts/check-example.mjs'])
  expect(directNodeArgs('node ./scripts/lib/parser.cjs')).toEqual(['./scripts/lib/parser.cjs'])
  expect(directNodeArgs(`node -e 'console.log("$HOME; \\n")'`)).toEqual(['-e', 'console.log("$HOME; \\n")'])
  expect(directNodeArgs(`node -e "console.log('hello')"`)).toEqual(['-e', "console.log('hello')"])
  expect(directNodeArgs("node -e 'a\nb'")).toEqual(['-e', 'a\nb'])
})

it('keeps shell syntax and nonliteral arguments on the existing shell path', () => {
  for (const command of [
    'node -e "echo $HOME"', 'node -e "echo `pwd`"', 'node -e "a\\b"',
    "node -e 'bad", "node -e 'one' 'two'", 'node -e "x" >>report',
    'node a.js && node b.js', 'node a.js | cat', 'node *.js', 'node -x.js',
    'node a.js more', 'node "$P/a.js"', 'env node a.js',
  ]) expect(directNodeArgs(command), command).toBeNull()
})

it.skipIf(process.platform === 'win32')('preserves each plain argument to repository scripts', () => {
  expect(directNodeArgs('node scripts/probes/check.mjs --probe size1 --level=3')).toEqual([
    'scripts/probes/check.mjs', '--probe', 'size1', '--level=3',
  ])
  expect(directNodeArgs('node --experimental-strip-types scripts/example.ts flag')).toEqual([
    '--experimental-strip-types', 'scripts/example.ts', 'flag',
  ])
  for (const arg of ['*', '~', '$HOME', 'x;exit', '$(id)', 'a|b', 'a&b', '"abc"', '>out', 'a\\ b', 'a\nc', '']) {
    expect(directNodeArgs('node scripts/example.mjs ' + arg)).toBeNull()
  }
  expect(directNodeArgs('node --require=custom scripts/example.mjs')).toBeNull()
})

it.skipIf(process.platform === 'win32')('keeps the probe loader and literal eval arguments intact', () => {
  const flags = '--experimental-strip-types --no-warnings --import ./scripts/probe-ts.mjs'
  expect(directNodeArgs('node ' + flags + ' scripts/check.mjs')).toEqual([...flags.split(' '), 'scripts/check.mjs'])
  expect(directNodeArgs('node ' + flags + " -e 'console.log(1)'")).toEqual([...flags.split(' '), '-e', 'console.log(1)'])
  const code = 'quote" dollar$ backtick\x60 slash\\'
  const quoted = code.replace(/["$\x60\\]/g, '\\$&')
  expect(directNodeArgs('node --input-type=module -e "' + quoted + '"')).toEqual(['--input-type=module', '-e', code])
  for (const tail of ['-e "a$HOME"', '-e "a\x60id\x60"', '-e "x" | cat', 'a.mjs && b', '--import ./other.mjs a.mjs']) {
    expect(directNodeArgs('node ' + flags + ' ' + tail)).toBeNull()
  }
})

it.skipIf(process.platform === 'win32')('keeps regex punctuation and rejects continuations or expansions', () => {
  const code = '/foo\\(bar\\)\\.\\[\\]/.test(input)'
  expect(directNodeArgs('node -e "' + code + '"')).toEqual(['-e', code])
  for (const body of ['x\\\ny', '\\($HOME', '\\.\x60pwd\x60', '\\\\$HOME', '\\." && echo "x']) {
    expect(directNodeArgs('node -e "' + body + '"')).toBeNull()
  }
})
