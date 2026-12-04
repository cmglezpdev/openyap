import { expect, test } from 'vitest'
import { checkUi } from './check-ui.mjs'

const file = 'src/renderer/app/Fixture.tsx'

test.each([
  '<Item render={<button />} />',
  '<iframe title="Guide" />',
  '<input type="file" hidden />',
  '<Button className="size-full" />',
])('accepts legitimate UI composition: %s', (jsx) => {
  expect(
    checkUi({
      [file]: `import { Button, Item } from '@/components/ui/button'; const fixture = ${jsx}`,
    }),
  ).toEqual([])
})

test('single-quoted CSS URL fragments are not literal colours', () => {
  expect(
    checkUi({ 'src/renderer/app/globals.css': ".mark { background: url('sprite.svg#fff'); }" }),
  ).toEqual([])
})

test.each([
  ['<button />', 'raw-control'],
  ['<div title="Hint" />', 'title-hint'],
  ['<input type="text" hidden />', 'raw-control'],
  ['<Button className="bg-red-500" />', 'call-site-look'],
  ['<Button className="h-10" />', 'call-site-look'],
])('rejects UI that belongs in a component: %s', (jsx, kind) => {
  const findings = checkUi({
    [file]: `import { Button } from '@/components/ui/button'; const fixture = ${jsx}`,
  })

  expect(findings.map((finding) => finding.kind)).toContain(kind)
  expect(findings.every((finding) => /Use|add a variant/.test(finding.text))).toBe(true)
})

test('native render exceptions do not exempt neighbouring controls', () => {
  expect(
    checkUi({ [file]: 'const fixture = <><Item render={<button />} /><button /></>' }).map(
      (finding) => finding.kind,
    ),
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
