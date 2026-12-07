import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode, RefObject } from 'react'
import { ShieldCheck } from 'lucide-react'
import {
  baseUrl,
  isHosted,
  keyName,
  keySecret,
  providerKind,
  providerNames,
} from '@shared/settings'
import type { ProviderKind } from '@shared/settings'
import { Logo } from '@/components/logo'
import { Collapse } from '@/components/motion'
import { Button } from '@/components/ui/button'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { logoId } from '@/lib/logos'
import { useSettings } from '@/settings/settings-context'
import { keyProblem, nameTaken, rejected } from './keys'
import type { Key } from './keys'

type Values = { name: string; url: string; secret: string }
type Problems = Partial<Record<keyof Values, string>>

// In the order the form offers them, with an example name for each.
const namePlaceholders: Record<ProviderKind, string> = {
  gateway: 'Personal gateway',
  openrouter: 'Personal OpenRouter',
  'openai-compatible': 'Groq',
}

const firstIssue = (result: { success: boolean; error?: { issues: { message: string }[] } }) =>
  result.error?.issues[0]?.message ?? ''

function problemsOf(values: Values, provider: ProviderKind, keys: readonly Key[]): Problems {
  const name =
    firstIssue(keyName.safeParse(values.name)) ||
    (nameTaken(values.name, keys) ? 'Another key has this name' : '')

  const url = isHosted(provider)
    ? ''
    : values.url.trim()
      ? firstIssue(baseUrl.safeParse(values.url))
      : 'Enter a full URL, like https://api.openai.com/v1'

  const secret = firstIssue(keySecret.safeParse(values.secret))

  return { ...(name && { name }), ...(url && { url }), ...(secret && { secret }) }
}

/** Adds a key. */
export function KeyForm({
  wide = false,
  onAdded,
  onCancel,
}: {
  wide?: boolean
  onAdded: (key: Key) => void
  onCancel?: () => void
}) {
  const id = useId()
  const { settings, addKey } = useSettings()
  const [provider, setProvider] = useState<ProviderKind>('gateway')
  const [values, setValues] = useState<Values>({ name: '', url: '', secret: '' })
  const [problems, setProblems] = useState<Problems>({})
  const [phase, setPhase] = useState<'idle' | 'checking' | 'unverified' | 'storing'>('idle')
  const attempt = useRef(0)

  // A check that answers after the form closed must not store its key.
  useEffect(
    () => () => {
      attempt.current++
    },
    [],
  )

  const inputs: Record<keyof Values, RefObject<HTMLInputElement | null>> = {
    name: useRef(null),
    url: useRef(null),
    secret: useRef(null),
  }

  function fail(next: Problems) {
    setProblems(next)

    const first = (['name', 'url', 'secret'] as const).find((field) => next[field])

    if (first) inputs[first].current?.focus()
  }

  // An edit drops the check in flight, so that check cannot store the text it started with.
  function edited() {
    if (phase === 'storing') return

    attempt.current++
    setPhase('idle')
  }

  async function submit(check = true) {
    if (phase === 'checking' || phase === 'storing' || (!check && phase !== 'unverified')) return

    setPhase('idle')

    const found = problemsOf(values, provider, settings?.keys ?? [])

    if (Object.keys(found).length) return fail(found)

    setProblems({})

    const mine = ++attempt.current
    const source = { provider, baseUrl: isHosted(provider) ? null : values.url }

    if (check) {
      setPhase('checking')

      const problem = await keyProblem(source, values.secret)

      if (attempt.current !== mine) return

      if (problem) {
        setPhase(rejected(problem) ? 'idle' : 'unverified')

        // An OpenAI-compatible server that does not answer is most often a wrong URL.
        return fail(
          isHosted(provider) || rejected(problem) ? { secret: problem } : { url: problem },
        )
      }
    }

    setPhase('storing')

    const reply = await window.openyapApp
      .addKey({ name: values.name, key: values.secret, ...source })
      .catch(() => ({ ok: false as const, error: 'Could not store the key' }))

    setPhase('idle')
    if (!reply.ok)
      return fail(
        reply.error.includes('this name') ? { name: reply.error } : { secret: reply.error },
      )

    addKey(reply.value)
    onAdded(reply.value)
  }

  function field(
    name: keyof Values,
    label: string,
    placeholder: string,
    more?: { type?: 'password'; autoFocus?: boolean },
  ): ReactNode {
    const problem = problems[name]

    return (
      <Field>
        <FieldLabel size="sm" htmlFor={`${id}-${name}`}>
          {label}
        </FieldLabel>
        <Input
          ref={inputs[name]}
          id={`${id}-${name}`}
          autoComplete="off"
          spellCheck={false}
          placeholder={placeholder}
          value={values[name]}
          aria-invalid={Boolean(problem)}
          aria-describedby={problem ? `${id}-${name}-problem` : undefined}
          onChange={(event) => {
            edited()
            setValues({ ...values, [name]: event.target.value })
            setProblems({ ...problems, [name]: undefined })
          }}
          {...more}
        />
        {problem && <FieldError id={`${id}-${name}-problem`}>{problem}</FieldError>}
      </Field>
    )
  }

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
    >
      <Field>
        <FieldLabel size="sm" id={`${id}-provider`}>
          Provider
        </FieldLabel>
        <ToggleGroup
          variant="outline"
          aria-labelledby={`${id}-provider`}
          orientation={wide ? 'horizontal' : 'vertical'}
          className={wide ? 'grid w-full grid-cols-3' : 'w-full'}
          value={[provider]}
          onValueChange={([next]) => {
            if (!next) return

            edited()
            setProvider(providerKind.parse(next))
            setProblems({})
          }}
        >
          {(Object.keys(namePlaceholders) as ProviderKind[]).map((kind) => (
            <ToggleGroupItem key={kind} value={kind}>
              <Logo id={logoId(kind)} className="size-3.5" />
              {providerNames[kind]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </Field>
      <div className={wide ? 'mt-3.5 grid grid-cols-2 gap-2' : 'mt-3.5 grid gap-3.5'}>
        {field('name', 'Name', namePlaceholders[provider], {
          autoFocus: true,
        })}
        {field('secret', 'API key', 'Paste the key', { type: 'password' })}
      </div>
      <Collapse open={!isHosted(provider)} className="-mx-1 px-1 pt-3.5 pb-1">
        {field('url', 'Base URL', 'https://api.groq.com/openai/v1')}
      </Collapse>
      <div className="mt-3.5 flex items-center justify-end gap-2">
        {(wide || phase !== 'unverified') && (
          <span className="flex min-w-0 flex-1 items-center gap-1.5 text-xs text-muted-foreground">
            <ShieldCheck className="size-3.25 shrink-0" aria-hidden="true" />
            Encrypted with the macOS Keychain
          </span>
        )}
        {onCancel && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              attempt.current++
              setPhase('idle')
              onCancel()
            }}
          >
            Cancel
          </Button>
        )}
        {phase === 'unverified' && (
          <Button variant="outline" size="sm" onClick={() => void submit(false)}>
            Add without checking
          </Button>
        )}
        <Button type="submit" size="sm" disabled={phase === 'checking' || phase === 'storing'}>
          {phase === 'checking' ? 'Checking key…' : 'Add key'}
        </Button>
      </div>
    </form>
  )
}
