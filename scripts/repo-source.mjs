import { globSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { parseSync } from 'vite'

export function unusedUiExports() {
  const files = globSync('src/renderer/**/*.{ts,tsx}')
  const used = new Map()
  const exports = []

  for (const file of files) {
    const { program, errors } = parseSync(file, readFileSync(file, 'utf8'))

    if (errors.length) throw new Error(`${file}: ${errors[0].message}`)

    for (const node of program.body) {
      if (
        node.type === 'ImportDeclaration' ||
        (node.type === 'ExportNamedDeclaration' && node.source)
      ) {
        const specifier = node.source.value

        const target = specifier.startsWith('@/')
          ? resolve('src/renderer/app', specifier.slice(2))
          : specifier.startsWith('@renderer/')
            ? resolve('src/renderer', specifier.slice(10))
            : resolve(dirname(file), specifier)

        if (!used.has(target)) used.set(target, new Set())

        for (const item of node.specifiers) {
          const name =
            item.type === 'ImportNamespaceSpecifier'
              ? '*'
              : item.type === 'ImportDefaultSpecifier'
                ? 'default'
                : (item.imported ?? item.local)?.name

          used.get(target).add(name)
        }
      }
      if (
        file.startsWith('src/renderer/app/components/ui/') &&
        node.type === 'ExportDefaultDeclaration'
      )
        exports.push({ file, name: 'default' })

      if (
        !file.startsWith('src/renderer/app/components/ui/') ||
        node.type !== 'ExportNamedDeclaration'
      )
        continue

      for (const item of node.specifiers) exports.push({ file, name: item.exported.name })
      if (node.declaration?.id) exports.push({ file, name: node.declaration.id.name })

      for (const item of node.declaration?.declarations ?? [])
        exports.push({ file, name: item.id.name })
    }
  }

  return exports.filter(({ file, name }) => {
    const names = used.get(resolve(file.replace(/\.tsx$/, ''))) ?? used.get(resolve(file))

    return !names?.has(name) && !names?.has('*')
  })
}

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
