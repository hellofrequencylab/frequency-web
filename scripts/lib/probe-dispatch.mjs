// Some multi-row scripts select a synchronous check by the first script
// argument. Only the exact top-level lookup nodes may use computed access.
// The caller must still inspect the whole program, including every branch.
function member(node, name, property) {
  return node?.type === 'MemberExpression' && !node.optional && !node.computed &&
    node.object.type === 'Identifier' && node.object.name === name && node.property.name === property
}

function ownsAction(table, argument) {
  const keys = new Set()
  for (const entry of table.properties) {
    if (entry.type !== 'Property' || entry.computed || entry.kind !== 'init' ||
        entry.method || entry.shorthand || entry.value.type !== 'ArrowFunctionExpression' ||
        entry.value.async || entry.value.generator) return false
    const name = entry.key.type === 'Identifier' ? entry.key.name : entry.key.value
    if (typeof name !== 'string' || keys.has(name) || name === 'prototype' ||
        Object.hasOwn(Object.prototype, name)) return false
    keys.add(name)
  }
  return keys.has(argument)
}

export function dispatchReads(tree, args) {
  const none = new Set()
  if (tree.sourceType !== 'module' || args.length !== 2 || typeof args[1] !== 'string' ||
      !/^[\w-]+$/.test(args[1])) return none

  let table, key
  const reads = new Set()
  const uses = new Set()
  // The only accepted uses are a binding from the map, a direct no-argument
  // call in a const initializer, or a top-level guard against a missing key.
  function select(node) {
    if (!table || !key || node?.type !== 'MemberExpression' || !node.computed || node.optional ||
        node.object.type !== 'Identifier' || node.object.name !== table.name ||
        node.property.type !== 'Identifier' || node.property.name !== key.name) return
    reads.add(node)
    uses.add(node.object)
  }
  for (const statement of tree.body) {
    if (statement.type === 'IfStatement') {
      let test = statement.test
      if (test.type === 'LogicalExpression' && test.operator === '||' &&
          test.left.type === 'UnaryExpression' && test.left.operator === '!' &&
          test.left.argument.type === 'Identifier' && test.left.argument.name === key?.name) test = test.right
      if (test.type === 'UnaryExpression' && test.operator === '!') select(test.argument)
      continue
    }
    if (statement.type !== 'VariableDeclaration' || statement.kind !== 'const' ||
        statement.declarations.length !== 1) continue
    const { id, init } = statement.declarations[0]
    if (id.type !== 'Identifier' || !init || ['Object', 'process', 'console', 'require'].includes(id.name)) continue
    if (init.type === 'ObjectExpression' && ownsAction(init, args[1])) {
      if (table) return none
      table = id
    } else if (init.type === 'MemberExpression' && init.computed && !init.optional &&
        init.property.type === 'Literal' && init.property.value === 2 && member(init.object, 'process', 'argv')) {
      if (key) return none
      key = id
      uses.add(init.object.object)
    } else if (init.type === 'CallExpression' && !init.optional && !init.arguments.length) {
      select(init.callee)
    } else select(init)
  }
  if (!reads.size) return none

  // Reject aliases, shadowed builtins, extra argv access and mutation. An
  // unknown-key diagnostic may enumerate keys without exposing the table.
  function safe(node, parent) {
    if (node.type === 'Identifier') {
      if (node.name === table.name) return node === table || uses.has(node)
      if (node.name === 'process') return uses.has(node) ||
        member(parent, 'process', 'exit') || member(parent, 'process', 'cwd')
      if (node.name === 'Object') return member(parent, 'Object', 'keys')
    }
    if (node.type === 'CallExpression' && !node.optional && member(node.callee, 'Object', 'keys') &&
        node.arguments.length === 1 && node.arguments[0].type === 'Identifier' &&
        node.arguments[0].name === table.name) uses.add(node.arguments[0])
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) {
        for (const child of value) if (child?.type && !safe(child, node)) return false
      } else if (value?.type && !safe(value, node)) return false
    }
    return true
  }
  return safe(tree) ? reads : none
}
