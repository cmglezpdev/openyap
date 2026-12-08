import { useRef, useState } from 'react'
import { Ellipsis, Pencil, RefreshCw, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import type { SettingsView } from '@shared/app-ipc'
import { keyLimits } from '@shared/secrets/limits'
import type { ModelRole } from '@shared/models'
import { Logo } from '@/components/logo'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuDescription,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from '@/components/ui/item'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useSettings } from '@/settings/settings-context'
import { DeleteKeyDialog, deleteKey, ReplaceKeyDialog } from './KeyDialogs'
import { mask, nameTaken, providerOfKey, readable, usedBy } from './keys'
import type { Key } from './keys'
import { modelRoles, roles } from './roles'
import type { Role } from './use-role'

const date = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' })

function focusAndSelect(input: HTMLInputElement | null) {
  input?.focus()
  input?.select()
}

function RenameField({
  target,
  keys,
  onDone,
}: {
  target: Key
  keys: readonly Key[]
  onDone: (refocus: boolean) => void
}) {
  const { save } = useSettings()
  const [name, setName] = useState(target.name)
  const [invalid, setInvalid] = useState(false)
  const done = useRef(false)

  async function rename(to: string): Promise<boolean> {
    const reply = await save(
      () => window.openyapApp.renameKey({ ref: target.ref, name: to }),
      'Could not rename the key',
    )

    if (!reply.ok) toast.error(reply.error)

    return reply.ok
  }

  async function finish(keep: boolean, refocus: boolean): Promise<void> {
    if (done.current) return

    const next = name.trim()

    if (keep && next && nameTaken(next, keys, target)) {
      setInvalid(true)
      toast.error('Another key has this name')

      return
    }

    done.current = true

    if (keep && next && next !== target.name && (await rename(next)))
      toast(`Renamed to ${next}`, {
        action: {
          label: 'Undo',
          onClick: () => {
            void rename(target.name)
          },
        },
      })

    onDone(refocus)
  }

  return (
    <Input
      ref={focusAndSelect}
      aria-label="Key name"
      aria-invalid={invalid}
      variant="inline"
      className="-mt-1.5 mb-0.5 -ml-1.75 w-55"
      maxLength={keyLimits.nameLength}
      value={name}
      onChange={(event) => {
        setName(event.target.value)
        setInvalid(false)
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') void finish(true, true)

        if (event.key === 'Escape') {
          event.stopPropagation()
          void finish(false, true)
        }
      }}
      onBlur={() => {
        void finish(true, false)
      }}
    />
  )
}

type Open = 'rename' | 'replace' | 'delete' | null

export function KeyRow({
  target,
  settings,
  roleOf,
}: {
  target: Key
  settings: SettingsView
  roleOf: Record<ModelRole, Role>
}) {
  const { save } = useSettings()
  const [open, setOpen] = useState<Open>(null)
  const pencil = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLButtonElement>(null)
  // Menu items open these after the menu has closed and given its focus back.
  const later = useRef<Open>(null)
  const used = usedBy(target, settings.models)
  const canRead = readable(target)
  const unused = modelRoles.filter((role) => !used.includes(role))
  const provider = providerOfKey(target)

  return (
    <Item data-key={target.ref}>
      <ItemMedia>
        <Logo id={provider.id} />
      </ItemMedia>
      <ItemContent>
        <ItemTitle onDoubleClick={() => setOpen('rename')}>
          {open === 'rename' ? (
            <RenameField
              target={target}
              keys={settings.keys}
              onDone={(refocus) => {
                setOpen(null)
                if (refocus)
                  requestAnimationFrame(() => menu.current?.focus({ preventScroll: true }))
              }}
            />
          ) : (
            <>
              <span className="truncate">{target.name}</span>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      ref={pencil}
                      variant="ghost"
                      size="icon-2xs"
                      aria-label={`Rename ${target.name}`}
                      className="-my-1 -ml-1 opacity-0 group-focus-within/item:opacity-100 group-hover/item:opacity-100"
                      onClick={() => setOpen('rename')}
                    />
                  }
                >
                  <Pencil />
                </TooltipTrigger>
                <TooltipContent>Rename</TooltipContent>
              </Tooltip>
            </>
          )}
        </ItemTitle>
        <ItemDescription className="flex min-w-0 gap-2.5">
          <span className="shrink-0 font-mono">{mask(target)}</span>
          <span className="truncate">{provider.name}</span>
          {canRead
            ? target.createdAt && (
                <span className="whitespace-nowrap @max-[640px]/page:hidden">
                  Added {date.format(new Date(target.createdAt))}
                </span>
              )
            : 'Delete it and add it again.'}
        </ItemDescription>
      </ItemContent>
      <ItemActions>
        {!canRead && <Badge variant="destructive">Unreadable</Badge>}
        {used.map((role) => {
          const { icon: Icon, name, page } = roles[role]

          return (
            <Tooltip key={role}>
              <TooltipTrigger
                render={
                  <Badge
                    variant="secondary"
                    render={<a href={`#${page}`} aria-label={`Open ${name}`} />}
                  />
                }
              >
                <Icon aria-hidden="true" />
                <span className="@max-[640px]/page:hidden">{name}</span>
              </TooltipTrigger>
              <TooltipContent>Open {name}</TooltipContent>
            </Tooltip>
          )
        })}
        <DropdownMenu
          onOpenChange={(shown) => {
            if (shown) later.current = null
          }}
          onOpenChangeComplete={(shown) => {
            if (!shown && later.current) setOpen(later.current)
          }}
        >
          <DropdownMenuTrigger
            render={
              <Button
                ref={menu}
                variant="ghost"
                size="icon-sm"
                aria-label={`Actions for ${target.name}`}
              />
            }
          >
            <Ellipsis />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" finalFocus={() => later.current !== 'rename'}>
            <DropdownMenuItem
              onClick={() => {
                later.current = 'rename'
              }}
            >
              <Pencil />
              Rename
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={!canRead}
              onClick={() => {
                later.current = 'replace'
              }}
            >
              <RefreshCw />
              Replace key…
              {!canRead && (
                <DropdownMenuDescription>This key cannot be read.</DropdownMenuDescription>
              )}
            </DropdownMenuItem>
            {canRead && unused.length > 0 && <DropdownMenuSeparator />}
            {canRead &&
              unused.map((role) => {
                const { icon: Icon, name, page } = roles[role]

                return (
                  <DropdownMenuItem
                    key={role}
                    onClick={() => {
                      void roleOf[role].chooseKey(target).then((inUse) => {
                        // It still needs a model of its server.
                        if (!inUse) location.hash = page
                      })
                    }}
                  >
                    <Icon />
                    Use for {name}
                  </DropdownMenuItem>
                )
              })}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              onClick={() => {
                if (used.length) later.current = 'delete'
                else void deleteKey(save, target, null)
              }}
            >
              <Trash2 />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </ItemActions>
      {open === 'replace' && <ReplaceKeyDialog target={target} onClose={() => setOpen(null)} />}
      {open === 'delete' && (
        <DeleteKeyDialog target={target} settings={settings} onClose={() => setOpen(null)} />
      )}
    </Item>
  )
}
