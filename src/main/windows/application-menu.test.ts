import { expect, test, vi } from 'vitest'
import { Menu } from 'electron'
import { createApplicationMenu } from './application-menu'

vi.mock('electron', () => ({
  Menu: {
    buildFromTemplate: vi.fn((template) => template),
    setApplicationMenu: vi.fn(),
  },
}))

test('the application About item opens the About page and standard editing menus remain available', () => {
  const open = vi.fn()

  createApplicationMenu({ open }, () => {})

  const template = vi.mocked(Menu.buildFromTemplate).mock.calls[0]?.[0]
  const submenu = template?.[0]?.submenu

  if (!Array.isArray(submenu)) throw new Error('Application submenu is missing')

  const about = submenu.find((item) => item.label === 'About OpenYap')

  if (!about?.click) throw new Error('About OpenYap is missing')

  Reflect.apply(about.click, undefined, [])
  expect(open).toHaveBeenCalledExactlyOnceWith('about')
  expect(Menu.setApplicationMenu).toHaveBeenCalledOnce()

  expect(template?.slice(1).map((item) => item.role)).toEqual([
    'fileMenu',
    'editMenu',
    'viewMenu',
    'windowMenu',
    'help',
  ])

  expect(submenu.map((item) => item.role).filter(Boolean)).toEqual([
    'services',
    'hide',
    'hideOthers',
    'unhide',
    'quit',
  ])
})

test('Help, Show Logs opens the log folder', () => {
  const showLogs = vi.fn()

  createApplicationMenu({ open: vi.fn() }, showLogs)

  const template = vi.mocked(Menu.buildFromTemplate).mock.calls.at(-1)?.[0]
  const help = template?.find((item) => item.role === 'help')?.submenu

  if (!Array.isArray(help)) throw new Error('Help menu is missing')

  const show = help.find((item) => item.label === 'Show Logs')

  if (!show?.click) throw new Error('Show Logs is missing')

  Reflect.apply(show.click, undefined, [])
  expect(showLogs).toHaveBeenCalledOnce()
})
