import { readFileSync } from 'node:fs'
import { parseSync } from 'vite'

export function e2eTitles(file) {
  const { program, errors } = parseSync(file, readFileSync(file, 'utf8'))

  if (errors.length) throw new Error(`${file}: ${errors[0].message}`)

  const titles = []
  // Local names bound to Playwright's test, so `import { test as proof }` is still collected.
  const names = new Set()

  for (const node of program.body) {
    if (node.type !== 'ImportDeclaration' || node.importKind === 'type') continue

    for (const item of node.specifiers) {
      if (item.type === 'ImportNamespaceSpecifier' && node.source.value === '@playwright/test')
        throw new Error(
          `${file}: import test by name from @playwright/test so its proofs can be listed.`,
        )
      if (item.type === 'ImportSpecifier' && item.imported.name === 'test')
        names.add(item.local.name)
    }
  }

  const registers = (callee) =>
    (callee.type === 'Identifier' && names.has(callee.name)) ||
    (callee.type === 'MemberExpression' &&
      callee.object.type === 'Identifier' &&
      names.has(callee.object.name) &&
      ['only', 'skip', 'fixme', 'fail'].includes(callee.property.name))

  function visit(node) {
    if (!node || typeof node !== 'object') return
    if (
      node.type === 'CallExpression' &&
      registers(node.callee) &&
      // test.skip(condition, reason) and test.skip() mark the running test. A registration ends with its body.
      (node.callee.type === 'Identifier' ||
        /^(?:Arrow)?FunctionExpression$/.test(node.arguments.at(-1)?.type))
    ) {
      const title = node.arguments[0]

      if (title?.type !== 'Literal' || typeof title.value !== 'string')
        throw new Error(
          `${file}: give every e2e proof a literal title and an allowlist reason in scripts/repo.test.ts.`,
        )

      titles.push(title.value)
    }

    for (const child of Object.values(node)) {
      if (Array.isArray(child)) child.forEach(visit)
      else if (child && typeof child === 'object') visit(child)
    }
  }

  visit(program)

  return titles
}
