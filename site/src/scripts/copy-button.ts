import { $, $$ } from './ease'
import { I } from './icons'

for (const button of $$('.copy')) {
  button.innerHTML = I('copy', 'i cp') + I('check', 'i ok')

  let timer: ReturnType<typeof setTimeout>

  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(button.dataset.copy ?? '')
    } catch {
      // The browser refused the clipboard: select the command so ⌘C copies it.
      const code = button.closest('[data-copy-box]')?.querySelector('code')

      if (code) getSelection()?.selectAllChildren(code)

      button.title = 'Press ⌘C to copy the selected command'

      return
    }

    button.removeAttribute('title')
    button.setAttribute('data-copied', '')
    clearTimeout(timer)
    timer = setTimeout(() => button.removeAttribute('data-copied'), 1500)
  })
}

const nav = $('#nav')

addEventListener('scroll', () => nav.classList.toggle('scrolled', scrollY > 8), { passive: true })
