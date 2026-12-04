import { $, $$ } from './ease'
import { I } from './icons'

for (const button of $$('.copy')) {
  button.innerHTML = I('copy', 'i cp') + I('check', 'i ok')

  let timer: ReturnType<typeof setTimeout>

  button.addEventListener('click', async () => {
    await navigator.clipboard.writeText(button.dataset.copy ?? '')
    button.setAttribute('data-copied', '')
    clearTimeout(timer)
    timer = setTimeout(() => button.removeAttribute('data-copied'), 1500)
  })
}

const nav = $('#nav')

addEventListener('scroll', () => nav.classList.toggle('scrolled', scrollY > 8), { passive: true })
