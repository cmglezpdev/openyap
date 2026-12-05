import { readFileSync } from 'node:fs'
import { parseSync } from 'vite'

export function e2eTitles(file) {
  const { program, errors } = parseSync(file, readFileSync(file, 'utf8'))

  if (errors.length) throw new Error(`${file}: ${errors[0].message}`)

  const titles = []

  function visit(node) {
    if (!node || typeof node !== 'object') return
    if (
      node.type === 'CallExpression' &&
      node.callee.type === 'Identifier' &&
      node.callee.name === 'test'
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
