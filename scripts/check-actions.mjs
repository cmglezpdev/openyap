import { readFileSync, readdirSync } from 'node:fs'

// A tag can move, so a third-party action runs only at a full commit SHA. Local ./ actions are ours.
export const unpinnedActions = (file, text) =>
  text.split('\n').flatMap((line, index) => {
    const ref = /^\s*(?:-\s+)?uses:\s*['"]?([^\s'"#]+)/.exec(line)?.[1]

    if (!ref || ref.startsWith('./') || /@[0-9a-f]{40}$/.test(ref)) return []

    return [`${file}:${index + 1}: ${ref}`]
  })

if (import.meta.url === `file://${process.argv[1]}`) {
  const dir = '.github/workflows'

  const problems = readdirSync(dir)
    .filter((name) => /\.ya?ml$/.test(name))
    .flatMap((name) => unpinnedActions(`${dir}/${name}`, readFileSync(`${dir}/${name}`, 'utf8')))

  if (problems.length > 0) {
    console.error(
      `Pin each action to the full commit SHA of its tag, with the version in a trailing comment.\n${problems.join('\n')}`,
    )

    process.exit(1)
  }
}
