import type { FilmRoot } from './types'
import { $ } from './ease'
import { makePill } from './pill'
import { makeApp } from './app/shell'

export function makeStage(root: FilmRoot) {
  const X = makeApp(root)

  root.insertAdjacentHTML('beforeend', '<div class="dockzone"></div><div class="hud"></div>')

  const pill = makePill($('.dockzone', root))
  const hud = $('.hud', root)

  X.reset()
  X.go('history', false)

  return { ...X, root, pill, hud }
}
