// Only for the Node production build. The Next SDK re-exports these exact core
// functions. Its instrumentation still initialises the shared scope and client.
// Parse, don't reprint: keep directives, comments, call sites and lazy boundaries.
const ts = module.require('typescript')
const reporting = new Set(['captureException', 'captureMessage', 'setTag', 'suppressTracing'])

function reportingOnly(scope, binding) {
  let calls = 0
  function unsupported(node) {
    if (node !== binding && ts.isIdentifier(node) && node.text === binding.text) {
      const access = node.parent
      if (!ts.isPropertyAccessExpression(access) || access.expression !== node ||
          !reporting.has(access.name.text) || !ts.isCallExpression(access.parent) ||
          access.parent.expression !== access) return true
      calls++
    }
    return ts.forEachChild(node, unsupported)
  }
  return !unsupported(scope) && calls > 0
}

function canUseCore(file, specifier) {
  const statement = specifier.parent
  if (ts.isImportDeclaration(statement)) {
    const clause = statement.importClause
    if (!clause || clause.name || clause.isTypeOnly || statement.attributes) return false
    const bindings = clause.namedBindings
    if (bindings && ts.isNamespaceImport(bindings)) return reportingOnly(file, bindings.name)
    return bindings && ts.isNamedImports(bindings) && bindings.elements.length > 0 &&
      bindings.elements.every(item => !item.isTypeOnly && reporting.has((item.propertyName || item.name).text))
  }

  // Only import(...).then(sdk => sdk.capture...(...)), never a namespace
  // returned to a caller, an arbitrary promise chain or a destructuring bind.
  if (!ts.isCallExpression(statement) || statement.expression.kind !== ts.SyntaxKind.ImportKeyword ||
      statement.arguments.length !== 1) return false
  const then = statement.parent
  if (!ts.isPropertyAccessExpression(then) || then.name.text !== 'then') return false
  const call = then.parent
  if (!ts.isCallExpression(call) || call.expression !== then || call.arguments.length !== 1) return false
  const callback = call.arguments[0]
  if (!ts.isArrowFunction(callback) || callback.parameters.length !== 1) return false
  const parameter = callback.parameters[0]
  return ts.isIdentifier(parameter.name) && !parameter.dotDotDotToken && !parameter.initializer &&
    reportingOnly(callback.body, parameter.name)
}

module.exports = function sentryReporting(source) {
  const file = ts.createSourceFile(this.resourcePath, source, ts.ScriptTarget.Latest, true)
  if (file.parseDiagnostics.length) return source
  const candidates = []
  function collect(node) {
    if (ts.isStringLiteral(node) && node.text === '@sentry/nextjs') candidates.push(node)
    ts.forEachChild(node, collect)
  }
  collect(file)
  if (candidates.length !== 1 || !canUseCore(file, candidates[0])) return source
  const specifier = candidates[0]
  return source.slice(0, specifier.getStart() + 1) + '@sentry/core' + source.slice(specifier.end - 1)
}
