import { fork } from 'node:child_process'
import { accessSync, constants, realpathSync, statSync } from 'node:fs'
import { delimiter, resolve } from 'node:path'
import { eligible } from './probe-eligibility.mjs'
import { readRepoText } from './repo-file.mjs'

// Only replace a literal 'node' when the shell would launch this exact
// executable. Missing PATH entries and custom loaders stay on the shell.
export function sameNodeRuntime() {
  if (process.platform === 'win32' || !process.versions.node.startsWith('22.') ||
      !process.env.PATH) return false
  // Preserve CI's ordinary heap limit in every host. A loader or custom
  // preload may require process startup semantics for each command.
  const options = process.env.NODE_OPTIONS?.trim()
  if (options && !/^--max-old-space-size=[1-9]\d*$/.test(options)) return false
  for (const dir of process.env.PATH.split(delimiter)) {
    const node = resolve(dir, 'node')
    try {
      accessSync(node, constants.X_OK)
      if (statSync(node).isFile()) return realpathSync(node) === realpathSync(process.execPath)
    } catch { /* continue the shell's PATH search */ }
  }
  return false
}

// POSIX double quotes preserve backslashes before regex escapes. Handle just
// a single literal Node program here, only if it also passes the complete
// read-only AST gate. A dollar immediately before / cannot expand a name.
function literalReadArgs(cmd) {
  const match = /^node -e "((?:[^"$\x60\\\r\n]|\\[!-~]|\$(?=\/))*)"$/.exec(cmd)
  if (!match) return null
  const source = match[1].replace(/\\(["$\x60\\])/g, '$1')
  return ['-e', source]
}

export function readProgram(cmd) {
  if (process.platform === 'win32') return null
  const single = /^node -e '([^'\r\n]*)'$/.exec(cmd)
  const script = /^node (scripts\/(?:[\w-]+\/)*[\w.-]+\.mjs(?: [\w-]+)?)$/.exec(cmd)
  const args = single ? ['-e', single[1]] : script ? script[1].split(' ') : literalReadArgs(cmd)
  if (!args) return null
  try {
    if (script && !statSync(args[0]).isFile()) return null
    const source = script ? readRepoText(args[0]) : args[1]
    return eligible(args, source) ? { args, source } : null
  } catch { return null }
}

// Startup is charged to the first predicate and teardown to the last.
// A missing, malformed or duplicated charge fails the entire run.
export function applyWorkerCosts(outcomes, pending, costs) {
  for (const [index, cpuMs] of costs) {
    if (!pending.delete(index) || !Number.isFinite(cpuMs) || cpuMs <= 0) throw Error('Invalid probe CPU attribution')
    const outcome = outcomes[index]
    if (outcome.cpuMs != null) throw Error('Duplicate CPU attribution')
    outcome.cpuMs = cpuMs
  }
  if (pending.size) throw Error('Incomplete worker CPU attribution')
}

// Every natural return has an independent fd 3 measurement. The real
// exit-time preload must always be present too, even after a native exit.
export function reconcileContextCpu(report, jobs, terminal) {
  const lines = report.trimEnd().split('\n')
  const total = Number(/^probe-cpu (\d+(?:\.\d+)?)$/.exec(lines.pop())?.[1])
  if (!Number.isFinite(total) || total <= 0 || !jobs.length ||
      lines.length !== jobs.length - Number(terminal)) throw Error('Invalid context CPU total')
  let previous = 0
  return jobs.map(({ cpu }, i) => {
    const last = i === jobs.length - 1
    const reported = Number(/^context-cpu (\d+(?:\.\d+)?)$/.exec(lines[i])?.[1])
    if (!(last && terminal) && !(reported > previous && reported <= cpu && cpu <= total)) {
      throw Error('Invalid context CPU sample')
    }
    const end = last ? total : cpu
    const cost = end - previous
    if (!(cost > 0)) throw Error('Invalid context CPU interval')
    previous = end
    return cost
  })
}

function createLane(env, timeout) {
  const entry = './probe-context.mjs'
  const child = fork(new URL(entry, import.meta.url), [], {
    env, execArgv: ['--experimental-vm-modules'], stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'ipc', 'pipe'],
  })
  const jobs = []
  let terminal = false
  let pending, failure, closing = false, report = '', stderr = ''
  child.stdio[3].setEncoding('utf8').on('data', data => { report += data })
  child.stderr.setEncoding('utf8').on('data', data => {
    if (stderr.length < 8192) stderr += data.slice(0, 8192 - stderr.length)
  })
  function fail(error) {
    failure ??= error
    if (pending) {
      clearTimeout(pending.timer)
      pending.reject(failure)
      pending = null
    }
    if (child.exitCode === null && child.signalCode === null) child.kill()
  }
  child.on('error', fail)
  child.on('message', msg => {
    if (!pending || msg.seq !== jobs.length || !Number.isInteger(msg.status) || msg.status !== 0 ||
        !Number.isFinite(msg.cpu) || typeof msg.stderr !== 'string') {
      fail(Error('Invalid worker result'))
      return
    }
    clearTimeout(pending.timer)
    jobs.push({ index: pending.index, cpu: msg.cpu })
    pending.resolve({ status: msg.status, signal: null, stderr: msg.stderr })
    pending = null
  })
  // Keep host diagnostics (e.g. Node's experimental module warning) separate
  // from the exact stderr of an explicit context exit.
  let diagnostic = ''
  const pipes = [child.stdio[3], child.stderr, child.stdio[5]]
  child.stdio[5].setEncoding('utf8').on('data', chunk => { diagnostic += chunk })
  const drained = pipes.map(stream =>
    new Promise(resolve => stream.once('close', resolve)))
  const exited = new Promise(resolve => child.once('exit', (code, signal) => {
    if (pending && !signal && [1, 2, 79, 127].includes(code)) {
      terminal = true
      clearTimeout(pending.timer)
      jobs.push({ index: pending.index })
      const job = pending
      pending = null
      Promise.all(drained).then(() => {
        let marker
        try { marker = JSON.parse(diagnostic) } catch { /* fail closed below */ }
        if (marker?.seq !== jobs.length - 1 || marker.code !== code || typeof marker.stderr !== 'string') {
          const error = Error('Unexpected context exit: ' + code + ' ' + stderr)
          fail(error)
          job.reject(error)
          return
        }
        job.resolve({ status: code, signal: null, stderr: marker.stderr })
      })
    } else if (code !== 0 || signal || pending || !closing) {
      fail(Error('Probe lane failed: ' + (signal || code) + ' ' + stderr))
    }
    resolve()
  }))
  return {
    get retired() { return terminal },
    run(index, args, source) {
      if (failure) throw failure
      if (pending || closing) throw Error('Probe lane unavailable')
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => fail(Error('Probe worker timed out')), timeout)
        pending = { index, resolve, reject, timer }
        child.send({ seq: jobs.length, args, source })
      })
    },
    async close() {
      closing = true
      if (child.connected) child.disconnect()
      await Promise.all([exited, ...drained])
      if (failure) throw failure
      const costs = reconcileContextCpu(report, jobs, terminal)
      return jobs.map((job, i) => [job.index, costs[i]])
    },
    stop() { fail(Error('Probe lane cancelled')) },
  }
}

export function createProbeLanes(env, timeout = 120_000) {
  const idle = [], lanes = []
  return {
    async run(index, args, source) {
      let lane = idle.pop()
      if (!lane) {
        lane = createLane(env, timeout)
        lanes.push(lane)
      }
      const result = await lane.run(index, args, source)
      if (!lane.retired) idle.push(lane)
      return result
    },
    async close() {
      const results = await Promise.all(lanes.map(lane => lane.close()))
      return results.flat()
    },
    stop() { for (const lane of lanes) lane.stop() },
  }
}
