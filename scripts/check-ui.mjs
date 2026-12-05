import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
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

export function checkUi(sources, allow = []) {
  const findings = []

  function report(file, line, kind, text) {
    const snippet = sources[file].split('\n')[line - 1].trim()

    findings.push({ file, line, kind, snippet, text })
  }

  function parse(file) {
    const text = sources[file]
    const { program, errors } = parseSync(file, text)

    if (errors.length) throw new Error(`${file}: ${errors[0].message}`)

    return { program, text }
  }

  function walk(node, visit, parent = null) {
    if (Array.isArray(node)) {
      for (const child of node) walk(child, visit, node)
    } else if (node && typeof node.type === 'string') {
      visit(node, parent)
      for (const child of Object.values(node))
        if (child && typeof child === 'object') walk(child, visit, node)
    }
  }

  // Local name -> the component's own name, so `import { Button as B }` is still checked as Button.
  function fromUi(program) {
    const names = new Map()

    walk(program, (node) => {
      if (node.type !== 'ImportDeclaration' || !/components\/ui\//.test(node.source.value)) return

      for (const item of node.specifiers)
        names.set(item.local.name, item.imported?.name ?? item.local.name)
    })

    return names
  }

  // The string a JSX attribute holds, whether written "x", {'x'} or {`x`}.
  function staticString(value) {
    const node = value?.type === 'JSXExpressionContainer' ? value.expression : value

    if (node?.type === 'Literal' && typeof node.value === 'string') return node.value
    if (node?.type === 'TemplateLiteral' && node.expressions.length === 0)
      return node.quasis[0].value.cooked

    return null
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

  for (const file of Object.keys(sources).filter(
    (file) => file.endsWith('.tsx') && !file.startsWith(ui + '/'),
  )) {
    const { program } = parse(file)
    const imported = fromUi(program)

    walk(program, (node) => {
      if (node.type !== 'JSXOpeningElement' || !imported.has(tagName(node))) return

      for (const prop of attributes(node)) {
        if (prop.name.name !== 'className') continue

        for (const name of strings(prop.value).join(' ').split(/\s+/).filter(Boolean)) {
          if (!controlClasses.has(name)) controlClasses.set(name, new Set())

          controlClasses.get(name).add(imported.get(tagName(node)))
        }
      }
    })
  }

  // Their size and shape are the content: a placeholder line, a chart, an icon.
  const free = /^(?:Skeleton|ChartContainer)$/

  const layoutText =
    /^text-(?:left|center|right|justify|start|end|wrap|nowrap|balance|pretty|ellipsis|clip)$/

  const look =
    /^(?:bg|text|font|leading|tracking|border|rounded|shadow|ring|outline|fill|stroke|decoration|p|px|py|pt|pr|pb|pl|from|via|to)(?:-|$)/

  const controlSize = /^(?:h|size|min-h|max-h)-/
  const control = /^(?:.*(?:Button|Trigger|Item|Action|Cancel)|Input|Checkbox|Badge|NativeSelect)$/

  // The part of a class that repaints the component. Position, margin, width and grid are layout.
  function repaints(tag, name) {
    const utility = name
      .replace(/^(?:(?:\[[^\]]*\]|[^:[\]]+(?:\[[^\]]*\])?):)*/, '')
      .replace(/^-/, '')

    if (/(?:^|:)(?:\[&|\*)/.test(name)) return true
    if (layoutText.test(utility) || utility === 'size-full') return false

    return look.test(utility) || (control.test(tag) && controlSize.test(utility))
  }

  function checkTsx(file) {
    const { program, text } = parse(file)
    const imported = fromUi(program)

    const line = (node) => text.slice(0, node.start).split('\n').length

    const rendered = new Set()

    // Base UI composition: a components/ui part renders the element passed as its render prop.
    walk(program, (node) => {
      if (node.type !== 'JSXOpeningElement' || !imported.has(tagName(node))) return

      for (const prop of attributes(node))
        if (prop.name.name === 'render' && prop.value?.expression?.type === 'JSXElement')
          rendered.add(prop.value.expression.openingElement)
    })

    walk(program, (node) => {
      if (node.type !== 'JSXOpeningElement') return

      const tag = tagName(node)
      const native = /^[a-z]/.test(tag)

      const props = attributes(node)

      const hiddenFile =
        tag === 'input' &&
        props.some((p) => p.name.name === 'type' && staticString(p.value) === 'file') &&
        props.some(
          (p) =>
            p.name.name === 'hidden' && (p.value === null || p.value?.expression?.value === true),
        )

      if (native && elements[tag] && !rendered.has(node) && !hiddenFile)
        report(
          file,
          line(node),
          'raw-control',
          `<${tag}> is a native control. Use ${elements[tag]} from @/components/ui; add a missing control with pnpm dlx shadcn@latest add <name> and keep existing files.`,
        )

      for (const prop of attributes(node)) {
        const name = prop.name.name
        const value = staticString(prop.value)

        if (native && name === 'role' && roles[value])
          report(
            file,
            line(prop),
            'hand-made-role',
            `role="${value}" builds a widget by hand. Use ${roles[value]} from @/components/ui.`,
          )
        if (native && /^aria-(pressed|selected|checked)$/.test(name))
          report(
            file,
            line(prop),
            'hand-made-role',
            `${name}. Use Toggle, ToggleGroup, Tabs or Checkbox.`,
          )
        if (native && tag !== 'iframe' && name === 'title')
          report(
            file,
            line(prop),
            'title-hint',
            'title attribute supplies a browser hint. Use Tooltip from @/components/ui.',
          )

        const component = imported.get(tag)

        if (name === 'className' && component && !free.test(component)) {
          const painted = strings(prop.value)
            .join(' ')
            .split(/\s+/)
            .filter((item) => item && repaints(component, item))

          if (painted.length)
            report(
              file,
              line(prop),
              'call-site-look',
              `${tag} is repainted with "${painted.join(' ')}". Call sites set only position, margin, width and grid; add a variant in ${program.body.find((item) => item.type === 'ImportDeclaration' && item.specifiers.some((spec) => spec.local.name === tag))?.source.value.replace('@/', '')}.tsx.`,
            )
        }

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
        if (c === '\\') i++
        else if (c === quote) quote = null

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
    const tokenBlock = /^(?::root|\[data-theme=(['"])[^'"]+\1\])$/
    const slot = /\[data-slot=(['"])([\w-]+)\1\]/g

    for (const rule of cssRules(sources[file])) {
      const selectors = rule.prelude.split(/,(?![^(]*\))/).map((selector) => selector.trim())
      const token = selectors.every((selector) => tokenBlock.test(selector))

      rule.text.split('\n').forEach((text, index) => {
        if (!token && colour.test(text.replace(/url\(\s*(?:(['"])[\s\S]*?\1|[^)'"]*)\s*\)/g, '')))
          report(
            file,
            rule.line + rule.prelude.split('\n').length - 1 + index,
            'colour',
            `colour outside a token block: ${text.trim()}. Define the colour in :root or a [data-theme] token block in globals.css, then reference the token.`,
          )
      })

      if (token) continue

      const head = rule.line + rule.prelude.split('\n').length - 1
      let offset = 0

      const declarations = rule.text
        .split(/;(?![^(]*\))/)
        .map((declaration) => {
          const lead = declaration.length - declaration.trimStart().length
          const line = head + rule.text.slice(0, offset + lead).split('\n').length - 1

          offset += declaration.length + 1

          return { property: declaration.split(':')[0].trim(), line }
        })
        .filter(({ property }) => property)

      const properties = declarations.map(({ property }) => property)

      const hits = new Set()
      let bare = true

      for (const selector of selectors) {
        const compounds = selector.split(/(?:\s*[>+~]\s*|\s+)(?![^([]*[)\]])/).filter(Boolean)

        // The rule styles its last part. An icon or a wildcard there styles the control around it.
        const subject = compounds
          .slice(-2)
          .slice(/^(?:svg|\*)/.test(compounds.at(-1)) ? 0 : -1)
          .join(' ')
          .replace(/:(?:has|not)\([^)]*\)/g, '')
          // :is() and :where() match one of their alternatives, so the subject of each alternative counts.
          .replace(
            /:(?:is|where)\(([^)]*)\)/g,
            (_, inner) =>
              ` ${inner
                .split(',')
                .map((alternative) =>
                  alternative
                    .trim()
                    .split(/\s*[>+~]\s*|\s+/)
                    .at(-1),
                )
                .join(' ')}`,
          )

        const classes = [...subject.matchAll(/\.([\w-]+)/g)].map((match) => match[1])
        const used = classes.flatMap((name) => [...(controlClasses.get(name) ?? [])])
        const slots = [...subject.matchAll(slot)].map((match) => match[2])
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
        `${[...hits].join(', ')} | ${selectors.join(', ').replace(/\s+/g, ' ')} { ${properties.join('; ')} }. Put the look in the component or a variant in components/ui; globals.css holds tokens, themes, shared utilities and keyframes.`,
      )
    }
  }

  for (const file of Object.keys(sources).filter((file) => !file.startsWith(ui + '/'))) {
    if (file.endsWith('.tsx')) checkTsx(file)
    if (file.endsWith('.css')) checkCss(file)
  }

  const used = new Set()

  const remaining = findings.filter((finding) => {
    // Each allowance covers one occurrence, so a second copy of the same snippet is reported.
    const index = allow.findIndex(
      (entry, index) =>
        !used.has(index) &&
        entry.file === finding.file &&
        entry.kind === finding.kind &&
        entry.snippet === finding.snippet &&
        entry.why?.trim(),
    )

    if (index < 0) return true

    used.add(index)

    return false
  })

  allow.forEach((entry, index) => {
    if (!used.has(index))
      remaining.push({
        ...entry,
        line: 1,
        text: `Stale UI allowance for ${JSON.stringify(entry.snippet)}. Remove it from scripts/check-ui.allow.json or update it to the current finding with a reason.`,
      })
  })

  return remaining
}

// A file deleted from the working tree but not from the index is skipped. Any other read error stops lint.
export function readSources(files, read = (file) => readFileSync(file, 'utf8')) {
  const sources = {}

  for (const file of files) {
    try {
      sources[file] = read(file)
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error
    }
  }

  return sources
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const files = execFileSync(
    'git',
    ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', app],
    { encoding: 'utf8' },
  )
    .split('\0')
    .filter((file) => /\.(tsx|css)$/.test(file) && !file.startsWith(ui + '/'))

  // Paths after the script name limit the check to those files, so a broken file elsewhere cannot stop it.
  const scope = process.argv.slice(2)
  const sources = readSources(scope.length ? files.filter((file) => scope.includes(file)) : files)

  const allow = JSON.parse(readFileSync('scripts/check-ui.allow.json', 'utf8')).filter(
    (entry) => !scope.length || scope.includes(entry.file),
  )

  const findings = checkUi(sources, allow)

  for (const { file, line, kind, text } of findings)
    console.log(`${file}:${line} [${kind}] ${text}`)
  console.log(`${Object.keys(sources).length} app files checked; ${findings.length} UI findings.`)
  process.exitCode = findings.length ? 1 : 0
}
