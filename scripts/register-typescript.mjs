import { registerHooks } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

const root = fileURLToPath(new URL('..', import.meta.url))
const aliases = { '@shared/': 'src/shared/', '@main/': 'src/main/', '@/': 'src/renderer/app/' }

registerHooks({
  resolve(specifier, context, next) {
    const alias = Object.keys(aliases).find((prefix) => specifier.startsWith(prefix))

    if (alias)
      specifier = pathToFileURL(resolve(root, aliases[alias] + specifier.slice(alias.length))).href

    let result

    try {
      result = next(specifier, context)
    } catch (error) {
      if (!specifier.startsWith('.') && !specifier.startsWith('file:')) throw error

      result = next(`${specifier}.ts`, context)
    }

    return result.url.endsWith('.ts') ? { ...result, format: 'module-typescript' } : result
  },
})
