import { expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import { compilerArgs } from './lib/compiler-startup-args.mjs'

const script = ['scripts/probes/markup.mjs']
const imports = "import ts from 'typescript'; import { JSDOM } from 'jsdom';"
const flags = ['--max-optimized-bytecode-size=192', '--single-threaded-gc', '--import', './scripts/lib/compiler-startup.mjs',
  '--import', './scripts/lib/dom-startup.mjs']
const supported = process.platform === 'darwin' && process.arch === 'x64' && ['22.23.4', '22.24.0'].includes(process.versions.node)

it('limits DOM startup tuning to eligible compiler jobs', () => {
  const eligible = supported && !/--(?:import|(?:experimental-)?loader|preserve-symlinks)\b/.test(process.env.NODE_OPTIONS ?? '')
  expect(compilerArgs(script, imports).includes(flags[5])).toBe(eligible)
  for (const source of [
    "import ts from 'typescript'", "import { JSDOM } from 'jsdom'",
    imports + "import native from '@napi-rs/canvas'", imports + 'process.execArgv',
    imports + 'process.env.DISABLE_SYSTEM_FONTS_LOAD', imports + 'GlobalFonts.families',
  ]) expect(compilerArgs(script, source)).not.toContain(flags[5])
})

it.skipIf(!supported)('preserves system font records, text widths and real pixel output', () => {
  const program = `
    const { JSDOM } = require('jsdom')
    const { createRequire } = require('node:module')
    const canvas = createRequire(require.resolve('jsdom'))('@napi-rs/canvas')
    const proxy = require('node:util').types.isProxy(canvas)
    const {document}=new JSDOM('<canvas></canvas>').window
    const ctx=document.querySelector('canvas').getContext('2d')
    const widths=['sans-serif','serif','monospace'].map(name=>{
      ctx.font='20px '+name
      return ctx.measureText('Frequency test').width
    })
    ctx.fillStyle='red'
    ctx.fillRect(0,0,2,2)
    const pixels=[...ctx.getImageData(1,1,1,1).data]
    const families=canvas.GlobalFonts.families
    const digest=require('node:crypto').createHash('sha256').update(JSON.stringify(families)).digest('hex')
    console.log(JSON.stringify({proxy,widths,pixels,count:families.length,digest}))
  `
  function read(options: string[]) {
    const result = spawnSync(process.execPath, [...options, '-e', program], {encoding:'utf8',timeout:30_000})
    expect(result.error).toBeUndefined()
    expect(result.status, result.stderr).toBe(0)
    return JSON.parse(result.stdout)
  }
  const eager = read([])
  const deferred = read(flags)
  expect(eager.proxy).toBe(false)
  expect(deferred.pixels).toEqual([255,0,0,255])
  expect(deferred).toEqual({ ...eager, proxy: !process.env.DISABLE_SYSTEM_FONTS_LOAD })
}, 65_000)
