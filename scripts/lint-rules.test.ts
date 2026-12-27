import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { afterAll, beforeAll, expect, test } from 'vitest'
import plugin from './lint-rules.mjs'

const inline = 'export const text = (e: unknown) => (e instanceof Error ? e.message : String(e))\n'
const literalError = "export const fail = () => new Error('Nope')\n"

// Each rule gets a file that breaks it and a file next to the line it draws that does not.
const cases = [
  ['shared-error-message', 'src/main/history/actions.ts', inline, 1],
  ['shared-error-message', 'src/shared/lib/error-message.ts', inline, 0],
  ['errors-in-errors-file', 'src/main/secrets/store.ts', literalError, 1],
  [
    'errors-in-errors-file',
    'src/main/secrets/template.ts',
    'export const fail = (n: number) => new Error(`No ${n}`)\n',
    1,
  ],
  ['errors-in-errors-file', 'src/main/secrets/errors.ts', literalError, 0],
  ['errors-in-errors-file', 'src/main/secrets/store.test.ts', literalError, 0],
  ['errors-in-errors-file', 'src/main/secrets/test-cipher.ts', literalError, 0],
  [
    'errors-in-errors-file',
    'src/main/secrets/wrap.ts',
    'export const wrap = (text: string) => new Error(text)\n',
    0,
  ],
  ['errors-in-errors-file', 'src/main/windows/pill.ts', literalError, 1],
  ['errors-in-errors-file', 'src/main/ipc/handlers/history.ts', literalError, 1],
  ['errors-in-errors-file', 'src/main/windows/errors.ts', literalError, 0],
  ['errors-in-errors-file', 'src/renderer/app/main.tsx', literalError, 0],
  [
    'lib-has-no-domain',
    'src/shared/lib/label.ts',
    "import { keyLimits } from '@shared/secrets/limits'\nexport const max = keyLimits\n",
    1,
  ],
  [
    'lib-has-no-domain',
    'src/shared/lib/count.ts',
    "import { countWords } from '@shared/lib/words'\nexport const count = countWords\n",
    0,
  ],
  [
    'adapter-knows-no-feature',
    'src/main/storage/history.ts',
    "import { createDictation } from '@main/dictation/dictation'\nexport const make = createDictation\n",
    1,
  ],
  [
    'adapter-knows-no-feature',
    'src/main/storage/types.ts',
    "import type { Dictation } from '@main/dictation/dictation'\nexport type Kept = Dictation\n",
    0,
  ],
  [
    'adapter-knows-no-feature',
    'src/main/ipc/handlers/models.ts',
    "import { createPipeline } from '@main/models/pipeline'\nexport const make = createPipeline\n",
    0,
  ],
  [
    'dictation-loads-alone',
    'src/main/dictation/reducer.ts',
    "import { countWords } from '@shared/lib/words'\nexport const count = countWords\n",
    1,
  ],
  [
    'dictation-loads-alone',
    'src/main/dictation/errors.ts',
    "import { initialState } from './reducer'\nexport const first = initialState\n",
    1,
  ],
  [
    'dictation-loads-alone',
    'src/main/dictation/dictation.ts',
    "import { errorMessage } from '@shared/lib/error-message'\nimport { initialState } from './reducer'\nexport const both = [errorMessage, initialState]\n",
    0,
  ],
  [
    'dictation-loads-alone',
    'src/main/dictation/session.ts',
    "import { countWords } from '@shared/lib/words'\nexport const count = countWords\n",
    0,
  ],
  [
    'limit-from-limits-object',
    'src/renderer/app/models/KeyRow.tsx',
    'export const Row = () => <input maxLength={60} />\n',
    1,
  ],
  [
    'limit-from-limits-object',
    'src/renderer/app/models/KeyForm.tsx',
    'export const Form = ({ max }: { max: number }) => <input maxLength={max} />\n',
    0,
  ],
  [
    'limit-from-limits-object',
    'src/shared/keys.ts',
    "import { z } from 'zod'\nexport const name = z.string().min(1).max(60)\nexport const move = z.number().min(-200)\nexport const end = z.string().length(4)\n",
    3,
  ],
  [
    'limit-from-limits-object',
    'src/main/providers/dates.ts',
    "import { z } from 'zod'\nconst limits = { name: 60 }\nexport const name = z.string().min(1).max(limits.name)\nexport const most = Math.max(2, 5)\n",
    0,
  ],
  [
    'screen-applies-no-rule',
    'src/renderer/app/dictionary/rules.ts',
    "import { dictionaryLimits } from '@shared/dictionary/limits'\nexport const long = (word: string) => word.length > dictionaryLimits.wordLength\n",
    1,
  ],
  [
    'screen-applies-no-rule',
    'src/renderer/app/dictionary/copy.ts',
    "import { dictionaryLimits } from '@shared/dictionary/limits'\nexport const room = (name: string) => dictionaryLimits.sectionNameLength - name.length\n",
    1,
  ],
  [
    'screen-applies-no-rule',
    'src/renderer/app/dictionary/messages.ts',
    "import { dictionaryErrors } from '@shared/dictionary/errors'\nexport const full = dictionaryErrors.full\n",
    1,
  ],
  [
    'screen-applies-no-rule',
    'src/renderer/app/models/PromptEditor.tsx',
    "import { cleanupLimits } from '@shared/cleanup/limits'\nexport const Editor = ({ text }: { text: string }) => (\n  <label>\n    {text.length} / {cleanupLimits.promptLength}\n    <textarea maxLength={cleanupLimits.promptLength} />\n  </label>\n)\n",
    0,
  ],
  [
    'screen-applies-no-rule',
    'src/renderer/app/dictionary/rules.test.ts',
    "import { dictionaryLimits } from '@shared/dictionary/limits'\nexport const long = 'a'.repeat(dictionaryLimits.wordLength + 1)\n",
    0,
  ],
  [
    'screen-applies-no-rule',
    'src/shared/dictionary/words.ts',
    "import { dictionaryLimits } from './limits'\nexport const long = (word: string) => word.length > dictionaryLimits.wordLength\n",
    0,
  ],
  [
    'checked-by-the-schema',
    'src/renderer/app/dictionary/merge.ts',
    "import type { CheckedSections } from '@shared/dictionary/dictionary'\nexport const merged = (sections: unknown) => sections as CheckedSections\nexport const twice = (sections: object) => sections as unknown as CheckedSections\n",
    2,
  ],
  [
    'checked-by-the-schema',
    'src/shared/dictionary/schema.ts',
    "import type { CheckedSections } from './dictionary'\nexport const accept = (sections: unknown) => sections as CheckedSections\n",
    0,
  ],
  [
    'locale-from-format',
    'src/renderer/app/models/ReleaseDate.tsx',
    "import { format } from 'date-fns'\nexport const day = new Intl.DateTimeFormat('en-US', { month: 'short' })\nexport const count = (n: number) => n.toLocaleString('en-US')\nexport const at = (n: number) => format(n, 'MMM d')\n",
    3,
  ],
  [
    'locale-from-format',
    'src/renderer/app/history/format.ts',
    "import { formatISO } from 'date-fns'\nimport { dateFormat } from '@shared/lib/format'\nexport const weekday = dateFormat({ weekday: 'long' })\nexport const key = (n: number) => formatISO(n)\nexport const name = (text: string) => text.toLocaleLowerCase()\n",
    0,
  ],
  [
    'locale-from-format',
    'src/shared/lib/format.ts',
    "export const integer = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })\n",
    0,
  ],
] as const

let root = ''
let found: { code: string; filename: string }[] = []

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'openyap-lint-'))

  for (const [, file, source] of cases) {
    mkdirSync(dirname(join(root, file)), { recursive: true })
    writeFileSync(join(root, file), source)
  }

  const rules = Object.fromEntries(cases.map(([name]) => [`openyap/${name}`, 'error']))

  writeFileSync(
    join(root, '.oxlintrc.json'),
    JSON.stringify({
      jsPlugins: [resolve('scripts/lint-rules.mjs')],
      categories: { correctness: 'off' },
      rules,
    }),
  )

  let output = ''

  try {
    output = execFileSync(resolve('node_modules/.bin/oxlint'), ['-f', 'json', '.'], {
      cwd: root,
      encoding: 'utf8',
    })
  } catch (error) {
    output = (error as { stdout: string }).stdout
  }

  found = JSON.parse(output).diagnostics
})

afterAll(() => rmSync(root, { recursive: true, force: true }))

test.each(cases)('%s reports %s', (name, file, _source, count) => {
  expect(found.filter((entry) => entry.filename === file).map((entry) => entry.code)).toEqual(
    Array.from({ length: count }, () => `openyap(${name})`),
  )
})

test.each(Object.keys(plugin.rules))(
  '%s is on and has a case that breaks it and one that does not',
  (name) => {
    const counts = cases.filter(([rule]) => rule === name).map(([, , , count]) => count > 0)
    const { rules } = JSON.parse(readFileSync('.oxlintrc.json', 'utf8'))

    expect(counts, 'Add its cases to scripts/lint-rules.test.ts.').toContain(true)
    expect(counts, 'Add its cases to scripts/lint-rules.test.ts.').toContain(false)
    expect(rules[`openyap/${name}`], 'Turn it on in .oxlintrc.json.').toBe('error')
  },
)
