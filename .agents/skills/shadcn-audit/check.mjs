// Mechanical part of the shadcn audit. Read-only. Run from the repo root:
//   node .agents/skills/shadcn-audit/check.mjs [--base <commit>] [--vendor] <files...>
// Prints one line per finding and exits 1 when there is any.
import { execFile, execFileSync } from 'node:child_process'
import { globSync, readFileSync } from 'node:fs'
import { basename } from 'node:path'
import { promisify } from 'node:util'
import { parseSync } from 'vite'

const app = 'src/renderer/app'
const ui = `${app}/components/ui`

const elements = {
  button: 'Button, Toggle or ToggleGroup',
  input: 'Input, Checkbox, Switch, RadioGroup or Slider',
  select: 'Select or NativeSelect',
  option: 'SelectItem or NativeSelectOption',
  textarea: 'Textarea',
  label: 'Label or FieldLabel',
  fieldset: 'FieldSet',
  legend: 'FieldLegend',
  table: 'Table',
  thead: 'TableHeader',
  tbody: 'TableBody',
  tr: 'TableRow',
  th: 'TableHead',
  td: 'TableCell',
  dialog: 'Dialog, AlertDialog or Popover',
  progress: 'Progress',
  meter: 'Progress',
  hr: 'Separator',
  details: 'Collapsible or Accordion',
  summary: 'CollapsibleTrigger or AccordionTrigger',
  kbd: 'Kbd',
}

const roles = {
  alert: 'Alert',
  alertdialog: 'AlertDialog',
  button: 'Button',
  checkbox: 'Checkbox',
  combobox: 'Select or Combobox',
  dialog: 'Dialog or Popover',
  listbox: 'Select',
  menu: 'DropdownMenu or ContextMenu',
  menuitem: 'DropdownMenuItem',
  option: 'SelectItem',
  progressbar: 'Progress',
  radio: 'RadioGroup or ToggleGroup',
  radiogroup: 'RadioGroup or ToggleGroup',
  slider: 'Slider',
  switch: 'Switch',
  tab: 'Tabs',
  tablist: 'TabsList',
  tabpanel: 'TabsContent',
  tooltip: 'Tooltip',
}

const colour = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(/

// What an app-wide rule on a bare [data-slot] may set. Everything else belongs to a variant.
const motion =
  /^(?:animation|transition|transform|scale|rotate|translate|opacity|-webkit-app-region|will-change|--tw-(?:ease|duration))/

const args = process.argv.slice(2)
const vendor = args.includes('--vendor')
const at = args.indexOf('--base')
const base = at === -1 ? null : args[at + 1]
const files = args.filter((arg, i) => !arg.startsWith('--') && (at === -1 || i !== at + 1))
const findings = []

// Added lines of each file since the base, so a finding can say whether this branch wrote it.
function addedLines(file) {
  if (!base) return null

  const lines = new Set()

  const diff = execFileSync('git', ['diff', '-U0', base, '--', file], {
    encoding: 'utf8',
    maxBuffer: 1 << 26,
  })

  if (!diff && execFileSync('git', ['ls-files', '--', file], { encoding: 'utf8' }) === '')
    return null

  for (const [, start, count = '1'] of diff.matchAll(/^@@ -\S+ \+(\d+)(?:,(\d+))? @@/gm))
    for (let i = 0; i < Number(count); i++) lines.add(Number(start) + i)

  return lines
}

const added = new Map()

function report(file, line, kind, text) {
  if (!added.has(file)) added.set(file, addedLines(file))

  const lines = added.get(file)
  const age = lines === null || lines.has(line) ? 'new' : 'already-there'

  findings.push({ file, line, kind, age, text })
}

function parse(file) {
  const text = readFileSync(file, 'utf8')
  const { program, errors } = parseSync(file, text)

  if (errors.length) throw new Error(`${file}: ${errors[0].message}`)

  return { program, text }
}

function walk(node, visit) {
  if (Array.isArray(node)) {
    for (const child of node) walk(child, visit)
  } else if (node && typeof node.type === 'string') {
    visit(node)
    for (const child of Object.values(node))
      if (child && typeof child === 'object') walk(child, visit)
  }
}

function fromUi(program) {
  const names = new Set()

  walk(program, (node) => {
    if (node.type !== 'ImportDeclaration' || !/components\/ui\//.test(node.source.value)) return

    for (const item of node.specifiers) names.add(item.local.name)
  })

  return names
}

function strings(node) {
  const found = []

  walk(node, (child) => {
    if (child.type === 'Literal' && typeof child.value === 'string') found.push(child.value)
    if (child.type === 'TemplateElement') found.push(child.value.raw)
  })

  return found
}

const tagName = (node) => (node.name.type === 'JSXIdentifier' ? node.name.name : '')

const attributes = (node) =>
  node.attributes.filter(
    (attribute) => attribute.type === 'JSXAttribute' && attribute.name.type === 'JSXIdentifier',
  )

// Every class that any app file puts on a shadcn component: class -> component names.
const controlClasses = new Map()

for (const file of globSync(`${app}/**/*.tsx`).filter((file) => !file.startsWith(ui))) {
  const { program } = parse(file)
  const imported = fromUi(program)

  walk(program, (node) => {
    if (node.type !== 'JSXOpeningElement' || !imported.has(tagName(node))) return

    for (const prop of attributes(node)) {
      if (prop.name.name !== 'className') continue

      for (const name of strings(prop.value).join(' ').split(/\s+/).filter(Boolean)) {
        if (!controlClasses.has(name)) controlClasses.set(name, new Set())

        controlClasses.get(name).add(tagName(node))
      }
    }
  })
}

function checkTsx(file) {
  const { program, text } = parse(file)

  const line = (node) => text.slice(0, node.start).split('\n').length

  walk(program, (node) => {
    if (node.type !== 'JSXOpeningElement') return

    const tag = tagName(node)
    const native = /^[a-z]/.test(tag)

    if (native && elements[tag])
      report(file, line(node), 'raw-control', `<${tag}>. Use ${elements[tag]}.`)

    for (const prop of attributes(node)) {
      const name = prop.name.name
      const value = prop.value?.type === 'Literal' ? prop.value.value : null

      if (native && name === 'role' && roles[value])
        report(file, line(prop), 'hand-made-role', `role="${value}". Use ${roles[value]}.`)
      if (native && /^aria-(pressed|selected|checked)$/.test(name))
        report(
          file,
          line(prop),
          'hand-made-role',
          `${name}. Use Toggle, ToggleGroup, Tabs or Checkbox.`,
        )
      if (native && name === 'title')
        report(file, line(prop), 'title-hint', 'title attribute. Use Tooltip.')
      if (
        (name === 'className' || name === 'style') &&
        strings(prop.value).some((s) => colour.test(s))
      )
        report(
          file,
          line(prop),
          'colour',
          `colour literal in ${name}. Use a token from globals.css.`,
        )
    }
  })
}

// Flat list of style rules with their line. At-rules are entered, keyframes are not.
function cssRules(text) {
  const clean = text.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '))
  const rules = []
  let start = 0
  let quote = null
  const stack = []

  for (let i = 0; i < clean.length; i++) {
    const c = clean[i]

    if (quote) {
      if (c === quote) quote = null

      continue
    }

    if (c === '"' || c === "'") quote = c
    else if (c === '{') {
      const raw = clean.slice(start, i)
      const lead = raw.length - raw.trimStart().length

      stack.push({
        prelude: raw.trim(),
        line: clean.slice(0, start + lead).split('\n').length,
        body: i + 1,
      })

      start = i + 1
    } else if (c === '}') {
      const rule = stack.pop()
      const inKeyframes = stack.some((parent) => parent.prelude.startsWith('@keyframes'))

      if (rule && !rule.prelude.startsWith('@') && !inKeyframes)
        rules.push({ ...rule, text: clean.slice(rule.body, i) })

      start = i + 1
    } else if (c === ';') start = i + 1
  }

  return rules.sort((a, b) => a.line - b.line)
}

function checkCss(file) {
  const controls = /(?<![\w.#-])(?:button|input|select|textarea|label)\b(?![-\w])/

  for (const rule of cssRules(readFileSync(file, 'utf8'))) {
    const selectors = rule.prelude.split(/,(?![^(]*\))/).map((selector) => selector.trim())
    const token = selectors.every((selector) => /^(?::root|\[data-theme='[^']+'\])$/.test(selector))

    rule.text.split('\n').forEach((text, index) => {
      if (!token && colour.test(text.replace(/url\("[^"]*"\)/g, '')))
        report(
          file,
          rule.line + rule.prelude.split('\n').length - 1 + index,
          'colour',
          `colour outside a token block: ${text.trim()}`,
        )
    })

    if (token) continue

    const properties = rule.text
      .split(/;(?![^(]*\))/)
      .map((declaration) => declaration.split(':')[0].trim())
      .filter(Boolean)

    const hits = new Set()
    let bare = true

    for (const selector of selectors) {
      const compounds = selector.split(/(?:\s*[>+~]\s*|\s+)(?![^([]*[)\]])/).filter(Boolean)

      // The rule styles its last part. An icon or a wildcard there styles the control around it.
      const subject = compounds
        .slice(-2)
        .slice(/^(?:svg|\*)/.test(compounds.at(-1)) ? 0 : -1)
        .join(' ')
        .replace(/:(?:has|not|is|where)\([^)]*\)/g, '')

      const classes = [...subject.matchAll(/\.([\w-]+)/g)].map((match) => match[1])
      const used = classes.flatMap((name) => [...(controlClasses.get(name) ?? [])])
      const slots = [...subject.matchAll(/\[data-slot='([\w-]+)'\]/g)].map((match) => match[1])
      const tag = subject.replace(/\[[^\]]*\]/g, '').match(controls)

      for (const name of [...used, ...slots, ...(tag ? [`<${tag[0]}>`] : [])]) hits.add(name)
      // Bare: one slot or plain tag with its states, and nothing that limits it to a place.
      if (classes.length || compounds.length > 1) bare = false
    }

    if (hits.size === 0) continue
    if (bare && properties.every((property) => motion.test(property))) continue

    report(
      file,
      rule.line,
      bare ? 'app-wide-css' : 'control-css',
      `${[...hits].join(', ')} | ${selectors.join(', ').replace(/\s+/g, ' ')} { ${properties.join('; ')} }`,
    )
  }
}

// A component file that differs from what the shadcn CLI writes.
async function checkVendor(names) {
  const run = promisify(execFile)

  // Quotes, spacing, trailing commas and 'use client' change with the CLI version, not by hand.
  const plain = (text) => text.replace(/["'`;,\s]/g, '').replace(/^useclient$/, '')

  for (const name of names) {
    const file = `${ui}/${name}.tsx`
    let stdout

    try {
      stdout = (
        await run('pnpm', ['dlx', 'shadcn@latest', 'add', name, '--diff', file], {
          maxBuffer: 1 << 26,
        })
      ).stdout
    } catch (error) {
      report(file, 1, 'vendor', `could not compare with the CLI: ${String(error).split('\n')[0]}`)
      continue
    }

    const lines = stdout.split('\n').map((line) => line.replace(/^│\s?│?\s?/, ''))

    const pick = (sign) =>
      lines
        .filter((line) => line.startsWith(sign) && !line.startsWith(sign.repeat(3)))
        .map((line) => line.slice(1))

    const mine = pick('-')
    const theirs = pick('+')
    const words = (list) => new Set(list.flatMap((line) => line.split(/[\s"'`]+/)).filter(Boolean))
    const [a, b] = [words(mine), words(theirs)]
    const same = plain(mine.join('')) === plain(theirs.join(''))
    const extra = [...a].filter((word) => !b.has(word) && plain(word))
    const missing = [...b].filter((word) => !a.has(word) && plain(word))

    if (!same && (extra.length || missing.length))
      report(
        file,
        1,
        'vendor',
        `added by hand: ${extra.join(' ') || 'nothing'} | removed by hand: ${missing.join(' ') || 'nothing'}`,
      )
  }
}

for (const file of files.filter((file) => !file.startsWith(ui))) {
  if (file.endsWith('.tsx')) checkTsx(file)
  if (file.endsWith('.css')) checkCss(file)
}

if (vendor)
  await checkVendor(
    globSync(`${ui}/*.tsx`)
      .map((file) => basename(file, '.tsx'))
      .sort(),
  )

for (const { file, line, kind, age, text } of findings)
  console.log(`${file}:${line} [${kind}] ${text} (${age})`)

const counts = Object.entries(Object.groupBy(findings, ({ kind }) => kind))
  .map(([kind, list]) => `${kind} ${list.length}`)
  .join(', ')

console.log(`\n${findings.length} findings${counts ? `: ${counts}` : ''}`)
process.exit(findings.length ? 1 : 0)
