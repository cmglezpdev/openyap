import { expect, test } from 'vitest'
import { projectFor } from './project-rules'

test('Cursor extracts the workspace from the observed S1 title', () => {
  expect(projectFor('com.todesktop.230313mzl4w4u92', { windowTitle: 'README.md — byo-harness', documentUrl: 'file:///Users/cmglezpdev/Dev/learning/byo-harness/README.md' })).toBe('byo-harness')
})
test('Cursor extracts the temporary workspace seen in the P5 live check', () => {
  expect(projectFor('com.todesktop.230313mzl4w4u92', { windowTitle: 'p5-openyap-p5-uL5Gp4.txt — p5-paste-workspace', documentUrl: 'file:///private/var/folders/k3/jr8v9npn2mz9q1bmg1fl345w0000gn/T/openyap-p5-uL5Gp4/p5-paste-workspace/p5-openyap-p5-uL5Gp4.txt' })).toBe('p5-paste-workspace')
})
test.each(['com.mitchellh.ghostty', 'unknown.app', 'toString', '__proto__'])('unrecognized app %s has no inferred project', bundleId => {
  expect(projectFor(bundleId, { windowTitle: '👻', documentUrl: 'file:///tmp/project/file.txt' })).toBeNull()
})
test('an editor without a workspace separator has no project', () => {
  expect(projectFor('com.microsoft.VSCode', { windowTitle: 'Welcome', documentUrl: null })).toBeNull()
})
test('an editor product suffix and remote workspace label are excluded', () => {
  expect(projectFor('com.microsoft.VSCode', { windowTitle: 'README.md — project [SSH: host] — Visual Studio Code', documentUrl: null })).toBe('project')
})

test('VS Code extracts the workspace from the real installed app title', () => {
  expect(projectFor('com.microsoft.VSCode', { windowTitle: 'README.md — p5-title-workspace', documentUrl: 'file:///private/tmp/oy-p5-titles-QLgGtr/p5-title-workspace/README.md' })).toBe('p5-title-workspace')
})
test('the installed Terminal uses tmux and reports no usable directory', () => {
  expect(projectFor('com.apple.Terminal', { windowTitle: 'Terminal — tmux — 120×30', documentUrl: null })).toBeNull()
})
test('Terminal prefers its document directory when available', () => {
  expect(projectFor('com.apple.Terminal', { windowTitle: 'Terminal — zsh — 80×24', documentUrl: 'file:///tmp/my%20project/' })).toBe('my project')
})
test('a directory in the Terminal title can identify its project', () => {
  expect(projectFor('com.apple.Terminal', { windowTitle: 'my-project — -zsh — 80×24', documentUrl: null })).toBe('my-project')
})
test('an invalid AX document URL does not turn a paste into a failure', () => {
  expect(projectFor('com.apple.Terminal', { windowTitle: 'Terminal', documentUrl: 'file:///tmp/bad%' })).toBeNull()
})
