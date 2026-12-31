// A narrow subset of POSIX sh. Only return argv when the shell has no
// expansion, redirection or command chaining to perform. Every ledger
// command still passes through the separate no-execute syntax checker.
const option = /^(--experimental-strip-types|--no-warnings|--disable-warning=[\w-]+|--input-type=module|--import \.\/scripts\/probe-ts\.mjs) /

export function directNodeArgs(command) {
  if (process.platform === 'win32' || !command.startsWith('node ')) return null
  let rest = command.slice(5)
  const flags = []
  for (let match; (match = option.exec(rest));) {
    flags.push(...match[1].split(' '))
    rest = rest.slice(match[0].length)
  }

  if (rest.startsWith('-e ')) {
    const single = /^-e '([^']*)'$/.exec(rest)
    if (single) return [...flags, '-e', single[1]]
    // POSIX double quotes preserve the slash before regex punctuation like
    // \( or \.. Strip it only for the four shell escapes below. Expansions,
    // continuations and unsupported escapes still go through the shell.
    const double = /^-e "((?:[^"$\x60\\]|\\[!-/:-@\x5b-\x60{-~])*)"$/.exec(rest)
    if (!double) return null
    return [...flags, '-e', double[1].replace(/\\(["$\x60\\])/g, '$1')]
  }

  if (/^(?:[.\w-]+\/)*[\w][\w.-]*\.[cm]?js$/.test(rest)) return [...flags, rest]
  const args = rest.split(' ')
  if (!/^scripts\/(?:[\w.-]+\/)*[\w.-]+\.[cm]?[jt]s$/.test(args[0])) return null
  if (!args.slice(1).every(arg => /^[\w./=-]+$/.test(arg))) return null
  return [...flags, ...args]
}
