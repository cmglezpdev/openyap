import { existsSync } from 'node:fs'
import { basename, dirname, join, relative, sep } from 'node:path'
import { modelFiles } from './dictation-model.mjs'

// The folders of src/main. check-layout.mjs fails when a folder is missing from this list.
export const mainFolders = {
  features: ['capture', 'dictation', 'history', 'hotkeys', 'models', 'telemetry', 'updates'],
  adapters: ['http', 'ipc', 'platform', 'providers', 'secrets', 'storage', 'windows'],
  process: ['app'],
}

// ipc is the adapter that hands a request to a feature, so it is the one adapter that imports them.
const leafAdapters = mainFolders.adapters.filter((folder) => folder !== 'ipc')

const errorMessageHelper = 'src/shared/lib/error-message.ts'

const pathOf = (context) => relative(context.cwd, context.filename).split(sep).join('/')
// Test files and the files that only tests load: test-server.ts, usage-fixture.ts, rows.fixture.ts.
const isTest = (file) => /(\.test|[.-]fixture)\.tsx?$|\/test-[^/]+$/.test(file)
const isString = (node) => node?.type === 'Literal' && typeof node.value === 'string'

const typeOnly = (node) =>
  node.importKind === 'type' ||
  (node.specifiers.length > 0 &&
    node.specifiers.every((specifier) => specifier.importKind === 'type'))

const rule = (create) => ({ create: (context) => create(context, pathOf(context)) })

const sharedErrorMessage = rule((context, file) => {
  if (!file.startsWith('src/') || file === errorMessageHelper) return {}

  return {
    ConditionalExpression(node) {
      const { test, consequent, alternate } = node

      if (test.type !== 'BinaryExpression' || test.operator !== 'instanceof') return
      if (test.left.type !== 'Identifier' || test.right.name !== 'Error') return

      const name = test.left.name

      const readsMessage =
        consequent.type === 'MemberExpression' &&
        consequent.object.name === name &&
        consequent.property.name === 'message'

      const stringifies =
        alternate.type === 'CallExpression' &&
        alternate.callee.name === 'String' &&
        alternate.arguments[0]?.name === name

      if (readsMessage && stringifies)
        context.report({ node, message: 'Use errorMessage from @shared/lib/error-message.' })
    },
  }
})

const hasErrorsFile = new Map()

const errorsInErrorsFile = rule((context, file) => {
  const folder = dirname(context.filename)

  if (!hasErrorsFile.has(folder)) hasErrorsFile.set(folder, existsSync(join(folder, 'errors.ts')))

  // Every folder of src/main has an errors.ts. Elsewhere a folder opts in by having one.
  const always = /^src\/main\/[^/]+\//.test(file)

  if (!file.startsWith('src/') || !(always || hasErrorsFile.get(folder))) return {}
  if (basename(file) === 'errors.ts' || isTest(file)) return {}

  return {
    NewExpression(node) {
      const [message] = node.arguments

      if (node.callee.name !== 'Error') return

      if (isString(message) || message?.type === 'TemplateLiteral')
        context.report({
          node,
          message: 'Add this message to the errors.ts of its folder and create the error from it.',
        })
    },
  }
})

const libHasNoDomain = rule((context, file) => {
  if (!file.startsWith('src/shared/lib/')) return {}

  return {
    ImportDeclaration(node) {
      const source = node.source.value

      if (source.startsWith('@shared/') && !source.startsWith('@shared/lib/'))
        context.report({
          node,
          message: `A helper in src/shared/lib belongs to no domain. Move it next to ${source}, or take the value as an argument.`,
        })
    },
  }
})

const adapterKnowsNoFeature = rule((context, file) => {
  const folder = /^src\/main\/([^/]+)\//.exec(file)?.[1]

  if (!leafAdapters.includes(folder) || isTest(file)) return {}

  return {
    ImportDeclaration(node) {
      const imported = /^@main\/([^/]+)\//.exec(node.source.value)?.[1]

      if (mainFolders.features.includes(imported) && !typeOnly(node))
        context.report({
          node,
          message: `The ${folder} adapter runs no feature code. Import only types from ${imported}, and let src/main/index.ts pass in what it needs.`,
        })
    },
  }
})

const dictationLoadsAlone = rule((context, file) => {
  const position = modelFiles.findIndex((entry) => entry.file === file)

  if (position === -1) return {}

  const loadedFirst = modelFiles.slice(0, position).map((entry) => entry.specifier)

  return {
    ImportDeclaration(node) {
      if (!loadedFirst.includes(node.source.value) && !typeOnly(node))
        context.report({
          node,
          message:
            'scripts/dictation-model.mjs loads this file without the rest of the app. Import only types here, or add the module to modelFiles in that script.',
        })
    },
  }
})

// A length of 0 or 1 says "empty" or "not empty". Any other number is a limit that a screen may repeat.
const isLimitNumber = (node) => {
  const value = node?.type === 'UnaryExpression' ? node.argument : node

  return value?.type === 'Literal' && typeof value.value === 'number' && value.value > 1
}

const bounds = ['min', 'max', 'length']

const limitFromLimitsObject = rule((context, file) => {
  if (!file.startsWith('src/') || isTest(file)) return {}

  const message =
    'Read this number from the limits object of its domain, so the field and the schema agree.'

  return {
    JSXAttribute(node) {
      if (!file.startsWith('src/renderer/')) return
      if (node.name.name !== 'maxLength' && node.name.name !== 'minLength') return

      const value =
        node.value?.type === 'JSXExpressionContainer' ? node.value.expression : node.value

      if (value?.type === 'Literal') context.report({ node, message })
    },
    // A schema bound, such as z.string().max(60).
    CallExpression(node) {
      const { callee } = node

      if (callee.type !== 'MemberExpression' || callee.object.name === 'Math') return

      if (bounds.includes(callee.property.name) && isLimitNumber(node.arguments[0]))
        context.report({ node, message })
    },
  }
})

const isLimit = (node) =>
  node?.type === 'MemberExpression' && /Limits$/.test(node.object.name ?? '')

// A screen shows a limit and hands it to a field. Whether a value breaks it is for the entity to say.
const screenAppliesNoRule = rule((context, file) => {
  if (!file.startsWith('src/renderer/') || isTest(file)) return {}

  return {
    ImportDeclaration(node) {
      if (/^@shared\/[^/]+\/errors$/.test(node.source.value))
        context.report({
          node,
          message:
            'A screen shows the message that the entity returns. Ask the entity whether the value is valid, and keep its errors in its folder.',
        })
    },
    BinaryExpression(node) {
      if (isLimit(node.left) || isLimit(node.right))
        context.report({
          node,
          message:
            'A screen applies no rule. Move this check into the folder of its entity in src/shared and call it from here.',
        })
    },
  }
})

const dictionarySchema = 'src/shared/dictionary/schema.ts'

// CheckedSections says that a schema accepted these sections. A cast would say it without the check.
const checkedByTheSchema = rule((context, file) => {
  if (file === dictionarySchema) return {}

  const check = (node) => {
    if (node.typeAnnotation.typeName?.name === 'CheckedSections')
      context.report({
        node,
        message:
          'Only a dictionary schema makes CheckedSections. Parse the sections with savedDictionary or editedDictionary, or change the dictionary through its methods.',
      })
  }

  return { TSAsExpression: check, TSTypeAssertion: check }
})

const formatHelper = 'src/shared/lib/format.ts'
const localeFormats = ['DateTimeFormat', 'NumberFormat', 'RelativeTimeFormat']
const localeMethods = ['toLocaleString', 'toLocaleDateString', 'toLocaleTimeString']

// The locale is written once, so a new one does not have to be found in every screen.
const localeFromFormat = rule((context, file) => {
  if (!file.startsWith('src/') || isTest(file) || file === formatHelper) return {}

  const message =
    'Format dates and numbers with @shared/lib/format, which holds the locale. Pass Intl options to dateFormat or numberFormat for a new format.'

  return {
    MemberExpression(node) {
      const intl = node.object.name === 'Intl' && localeFormats.includes(node.property.name)

      if (intl) context.report({ node, message })
    },
    CallExpression(node) {
      if (localeMethods.includes(node.callee.property?.name)) context.report({ node, message })
    },
    ImportDeclaration(node) {
      if (node.source.value !== 'date-fns') return

      for (const specifier of node.specifiers)
        if (specifier.imported?.name === 'format') context.report({ node: specifier, message })
    },
  }
})

export default {
  meta: { name: 'openyap' },
  rules: {
    'shared-error-message': sharedErrorMessage,
    'errors-in-errors-file': errorsInErrorsFile,
    'lib-has-no-domain': libHasNoDomain,
    'adapter-knows-no-feature': adapterKnowsNoFeature,
    'dictation-loads-alone': dictationLoadsAlone,
    'limit-from-limits-object': limitFromLimitsObject,
    'screen-applies-no-rule': screenAppliesNoRule,
    'checked-by-the-schema': checkedByTheSchema,
    'locale-from-format': localeFromFormat,
  },
}
