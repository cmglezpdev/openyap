import { useRef, useState } from 'react'
import { toast } from 'sonner'
import type { Reply, SettingsView } from '@shared/app-ipc'
import { keyEndOf, keySecret } from '@shared/secrets/schema'
import type { KeyRef } from '@shared/secrets/schema'
import { Logo } from '@/components/logo'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { OptionSelect } from '@/components/ui/option-select'
import { useSettings } from '@/settings/settings-context'
import {
  keyProblem,
  mask,
  providerOfKey,
  rejected,
  replacementsFor,
  sourceOf,
  usedBy,
} from './keys'
import type { Key } from './keys'
import { roles } from './roles'

type Save = (
  request: () => Promise<Reply<SettingsView>>,
  failure: string,
) => Promise<Reply<SettingsView>>

/** Deletes the key and offers to undo it. */
export async function deleteKey(save: Save, key: Key, replacement: KeyRef | null): Promise<void> {
  const reply = await save(
    () => window.openyapApp.deleteKey({ ref: key.ref, replacement }),
    'Could not delete the key',
  )

  if (!reply.ok) {
    toast.error(reply.error)

    return
  }

  toast(`${key.name} deleted`, {
    duration: 8000,
    action: {
      label: 'Undo',
      onClick: () => {
        void save(
          () => window.openyapApp.restoreKey({ ref: key.ref }),
          'Could not restore the key',
        ).then((restored) => {
          if (!restored.ok) toast.error(restored.error)
        })
      },
    },
  })
}

export function DeleteKeyDialog({
  target,
  settings,
  onClose,
}: {
  target: Key
  settings: SettingsView
  onClose: () => void
}) {
  const { save } = useSettings()
  const [open, setOpen] = useState(true)
  const { keys, models } = settings
  const [others] = useState(() => replacementsFor(target, keys, models))
  const [next, setNext] = useState<KeyRef | null>(others[0]?.ref ?? null)
  const [used] = useState(() => usedBy(target, models))
  const many = used.length > 1

  return (
    <AlertDialog
      open={open}
      onOpenChange={setOpen}
      onOpenChangeComplete={(shown) => {
        if (!shown) onClose()
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {target.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            {used.map((role) => roles[role].name).join(' and ')} {many ? 'use' : 'uses'} this key
            {others.length
              ? '. Choose the key to use instead.'
              : ` and ${many ? 'stop' : 'stops'} working until you choose another one.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {others.length > 0 && (
          <OptionSelect
            label="Use instead"
            value={next}
            onValueChange={setNext}
            options={others.map((key) => ({
              value: key.ref,
              label: key.name,
              icon: <Logo id={providerOfKey(key).id} />,
              hint: mask(key),
            }))}
          />
        )}
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={() => {
              setOpen(false)
              void deleteKey(save, target, next)
            }}
          >
            {others.length ? 'Switch and delete' : 'Delete'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

export function ReplaceKeyDialog({ target, onClose }: { target: Key; onClose: () => void }) {
  const { save } = useSettings()
  const [open, setOpen] = useState(true)
  const [secret, setSecret] = useState('')
  const [problem, setProblem] = useState('')
  const [phase, setPhase] = useState<'idle' | 'checking' | 'unverified' | 'storing'>('idle')
  const attempt = useRef(0)
  const input = useRef<HTMLInputElement>(null)

  function show(shown: boolean) {
    if (!shown) attempt.current++

    setOpen(shown)
  }

  async function submit(check = true) {
    if (phase === 'checking' || phase === 'storing' || (!check && phase !== 'unverified')) return

    setPhase('idle')

    const parsed = keySecret.safeParse(secret)

    if (!parsed.success) {
      setProblem(parsed.error.issues[0]?.message ?? 'Enter a key')
      input.current?.focus()

      return
    }

    setProblem('')

    const mine = ++attempt.current

    if (check) {
      setPhase('checking')

      const source = sourceOf(target)
      const problem = source && (await keyProblem(source, parsed.data))

      // A check that answers after Cancel or after an edit must not replace the key.
      if (attempt.current !== mine) return

      if (problem) {
        setPhase(rejected(problem) ? 'idle' : 'unverified')
        setProblem(problem)
        input.current?.focus()

        return
      }
    }

    setPhase('storing')

    const reply = await save(
      () => window.openyapApp.replaceKey({ ref: target.ref, key: parsed.data }),
      'Could not replace the key',
    )

    setPhase('idle')

    if (!reply.ok) {
      setProblem(reply.error)

      return
    }

    setOpen(false)
    toast.success(`${target.name} now ends in ${keyEndOf(parsed.data)}`)
  }

  return (
    <Dialog
      open={open}
      onOpenChange={show}
      onOpenChangeComplete={(shown) => {
        if (!shown) onClose()
      }}
    >
      <DialogContent initialFocus={input}>
        <form
          noValidate
          className="contents"
          onSubmit={(event) => {
            event.preventDefault()
            void submit()
          }}
        >
          <DialogHeader>
            <DialogTitle>Replace {target.name}</DialogTitle>
            <DialogDescription>
              The name and the models that use it stay. The old key is deleted.
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            <Field>
              <FieldLabel size="sm" htmlFor="replace-key">
                New key
              </FieldLabel>
              <Input
                ref={input}
                id="replace-key"
                type="password"
                autoComplete="off"
                placeholder="Paste the new key"
                value={secret}
                aria-invalid={Boolean(problem)}
                aria-describedby={problem ? 'replace-key-problem' : undefined}
                onChange={(event) => {
                  if (phase !== 'storing') {
                    attempt.current++
                    setPhase('idle')
                  }

                  setSecret(event.target.value)
                  setProblem('')
                }}
              />
              {problem && <FieldError id="replace-key-problem">{problem}</FieldError>}
            </Field>
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" onClick={() => show(false)}>
              Cancel
            </Button>
            {phase === 'unverified' && (
              <Button variant="outline" onClick={() => void submit(false)}>
                Replace without checking
              </Button>
            )}
            <Button type="submit" disabled={phase === 'checking' || phase === 'storing'}>
              {phase === 'checking' ? 'Checking key…' : 'Replace'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
