import { readFileSync, readdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { parse } from 'yaml'

// A tag can move, so a third-party action runs only at a full commit SHA. Local ./ actions are ours.
export function unpinnedActions(file, text) {
  const { jobs = {} } = parse(text) ?? {}

  return Object.entries(jobs)
    .flatMap(([job, { uses, steps = [] }]) => [
      ...(uses ? [[`jobs.${job}`, uses]] : []),
      ...steps.flatMap((step, index) =>
        step?.uses ? [[`jobs.${job}.steps[${index}]`, step.uses]] : [],
      ),
    ])
    .filter(([, ref]) => !ref.startsWith('./') && !/@[0-9a-f]{40}$/.test(ref))
    .map(([where, ref]) => `${file} ${where}: ${ref}`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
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
