import { endpoint, parseRelease, type Release } from '../data/release'

function apply({ version, dmg }: Release) {
  for (const element of document.querySelectorAll('[data-release-version]')) {
    element.textContent = version
  }

  if (!dmg) return

  for (const link of document.querySelectorAll<HTMLAnchorElement>('a[data-release-download]')) {
    link.href = dmg
  }
}

fetch(endpoint, { headers: { Accept: 'application/vnd.github+json' } })
  .then((response) => (response.ok ? response.json() : Promise.reject(response.status)))
  .then((data: unknown) => apply(parseRelease(data)))
  .catch(() => {})
