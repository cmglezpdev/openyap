import { expect, test } from 'vitest'
import { checkUi, readSources } from './check-ui.mjs'

const file = 'src/renderer/app/Fixture.tsx'

test.each([
  '<Item render={<button />} />',
  '<iframe title="Guide" />',
  '<input type="file" hidden />',
  "<input type={'file'} hidden />",
  '<Button className="size-full" />',
])('accepts legitimate UI composition: %s', (jsx) => {
  expect(
    checkUi({
      [file]: `import { Button, Item } from '@/components/ui/button'; const fixture = ${jsx}`,
    }),
  ).toEqual([])
})

test.each([
  ".mark { background: url('sprite.svg#fff'); }",
  '.mark { background: url(sprite.svg#fff); }',
])('CSS URL fragments are not literal colours: %s', (css) => {
  expect(checkUi({ 'src/renderer/app/globals.css': css })).toEqual([])
})

test.each([
  ['<button />', 'raw-control'],
  ['<div title="Hint" />', 'title-hint'],
  ['<input type="text" hidden />', 'raw-control'],
  ['<Button className="bg-red-500" />', 'call-site-look'],
  ['<Button className="h-10" />', 'call-site-look'],
  ['<B className="h-10" />', 'call-site-look'],
  ['<Mine render={<button />} />', 'raw-control'],
  ["<div role={'listbox'} />", 'hand-made-role'],
])('rejects UI that belongs in a component: %s', (jsx, kind) => {
  const findings = checkUi({
    [file]: `import { Button, Button as B } from '@/components/ui/button'; import { Mine } from './mine'; const fixture = ${jsx}`,
  })

  expect(findings.map((finding) => finding.kind)).toContain(kind)
  expect(findings.every((finding) => /Use|add a variant/.test(finding.text))).toBe(true)
})

test('native render exceptions do not exempt neighbouring controls', () => {
  expect(
    checkUi({
      [file]: `import { Item } from '@/components/ui/item'; const fixture = <><Item render={<button />} /><button /></>`,
    }).map((finding) => finding.kind),
  ).toEqual(['raw-control'])
})

test('allowances follow content, and unused allowances fail', () => {
  const sources = { [file]: '\n\nconst fixture = <div role="listbox" />' }

  const entry = {
    file,
    kind: 'hand-made-role',
    snippet: 'const fixture = <div role="listbox" />',
    why: 'A wrapping multiselect board needs a listbox.',
  }

  expect(checkUi(sources, [entry])).toEqual([])
  expect(checkUi({ [file]: `\n${sources[file]}` }, [entry])).toEqual([])

  expect(
    checkUi({ [file]: `${sources[file]}\nconst fixture = <div role="listbox" />` }, [entry]).map(
      (finding) => finding.kind,
    ),
  ).toEqual(['hand-made-role'])

  expect(checkUi({ [file]: 'const fixture = <div />' }, [entry])[0]?.text).toContain(
    'Remove it from scripts/check-ui.allow.json',
  )
})

test('render exempts only the element supplied to Base UI', () => {
  expect(
    checkUi({ [file]: 'const fixture = <Item render={<div><button /></div>} />' }).map(
      (finding) => finding.kind,
    ),
  ).toEqual(['raw-control'])
})

test('CSS colour literals still require tokens', () => {
  expect(
    checkUi({ 'src/renderer/app/globals.css': '.mark { color: #fff; }' }).map(
      (finding) => finding.kind,
    ),
  ).toEqual(['colour'])
})

test.each([
  ['.quote::before { content: "\\""; }\n.mark { color: #fff; }', 'colour'],
  [':is(button, input) { border-radius: 8px; }', 'app-wide-css'],
])('CSS rules are found and read in full: %s', (css, kind) => {
  expect(checkUi({ 'src/renderer/app/globals.css': css }).map((finding) => finding.kind)).toEqual([
    kind,
  ])
})

test('reading sources skips a file deleted from the working tree and stops on any other error', () => {
  const fail = (code: string) => () => {
    throw Object.assign(new Error(code), { code })
  }

  expect(
    readSources(['a.tsx', 'gone.tsx'], (file) => (file === 'a.tsx' ? 'x' : fail('ENOENT')())),
  ).toEqual({
    'a.tsx': 'x',
  })

  expect(() => readSources(['locked.tsx'], fail('EACCES'))).toThrow('EACCES')
})

test('an ancestor inside :is() is not the styled subject', () => {
  expect(
    checkUi({ 'src/renderer/app/globals.css': ':is(button .caption) { font-weight: 600; }' }),
  ).toEqual([])
})
