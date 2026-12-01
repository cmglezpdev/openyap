import { useRef, useState } from 'react'
import { ArrowLeft, ChevronsUpDown, KeyRound, Plus } from 'lucide-react'
import type { SettingsView } from '@shared/app-ipc'
import { Logo } from '@/components/logo'
import { Swap } from '@/components/motion'
import { Button } from '@/components/ui/button'
import { Command, CommandGroup, CommandItem, CommandList } from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  OptionBody,
  OptionHint,
  SelectChevron,
  selectTriggerClassName,
} from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { cn } from '@/lib/utils'
import { KeyForm } from './KeyForm'
import { mask, providerOfKey, readable } from './keys'
import { roles } from './roles'
import type { Role } from './use-role'

/** Chooses the key of a role, or adds one in place. */
export function KeyPicker({
  role,
  settings,
  open,
  onOpenChange,
}: {
  role: Role
  settings: SettingsView
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { keys } = settings
  const { key } = role
  const [adding, setAdding] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  const form = adding || !keys.length
  const { name } = roles[role.role]

  function close() {
    onOpenChange(false)
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next)
        if (next) setAdding(false)
        else role.forgetWanted()
      }}
    >
      {key ? (
        <PopoverTrigger
          data-size="default"
          className={cn(selectTriggerClassName, '-ml-1 max-w-80')}
          aria-label={`Key: ${key.name}, ${providerOfKey(key).name}`}
        >
          <span key={key.ref} className="flex min-w-0 animate-title items-center gap-2">
            <Logo id={providerOfKey(key).id} className="size-3.5" />
            <span className="truncate">{key.name}</span>
            <span className="font-mono text-xs text-muted-foreground">{mask(key)}</span>
          </span>
          <SelectChevron />
        </PopoverTrigger>
      ) : (
        <PopoverTrigger render={<Button className="-ml-1" />}>
          <KeyRound data-icon="inline-start" />
          {keys.length ? 'Choose a key' : 'Add a key to start'}
          {keys.length ? (
            <ChevronsUpDown data-icon="inline-end" />
          ) : (
            <Plus data-icon="inline-end" />
          )}
        </PopoverTrigger>
      )}
      <PopoverContent
        flush
        align="start"
        className="w-88"
        aria-label={form ? 'New API key' : `Key for ${name}`}
        initialFocus={form ? true : list}
      >
        <Swap id={form ? 'form' : 'list'} index={form ? 1 : 0} className="min-h-0">
          {form ? (
            <div className="p-3.5 pt-3">
              <div className="mb-3 flex h-6 items-center gap-2 font-medium">
                {keys.length > 0 && (
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label="Back to the keys"
                    onClick={() => setAdding(false)}
                  >
                    <ArrowLeft />
                  </Button>
                )}
                {role.wanted ? `Add a key to use ${role.wanted.label}` : 'New API key'}
              </div>
              <KeyForm
                onAdded={(added) => {
                  close()
                  void role.chooseKey(added)
                }}
              />
            </div>
          ) : (
            <Command
              ref={list}
              label={`Key for ${name}`}
              defaultValue={key?.ref}
              vimBindings={false}
              loop
            >
              <CommandList>
                <CommandGroup>
                  {keys.map((item) => (
                    <CommandItem
                      key={item.ref}
                      value={item.ref}
                      disabled={!readable(item)}
                      checked={item.ref === key?.ref}
                      onSelect={() => {
                        close()
                        void role.chooseKey(item)
                      }}
                    >
                      <Logo id={providerOfKey(item).id} className="mx-0.5" />
                      <OptionBody
                        description={
                          readable(item)
                            ? providerOfKey(item).name
                            : 'Cannot be read. Add it again.'
                        }
                      >
                        {item.name}
                      </OptionBody>
                      <OptionHint>
                        <span className="font-mono">{mask(item)}</span>
                      </OptionHint>
                    </CommandItem>
                  ))}
                </CommandGroup>
                <div className="-mx-1 my-1">
                  <Separator />
                </div>
                <CommandGroup>
                  <CommandItem value="add" onSelect={() => setAdding(true)}>
                    <Plus className="mx-0.5 text-muted-foreground" />
                    Add key…
                  </CommandItem>
                  <CommandItem
                    value="manage"
                    onSelect={() => {
                      close()
                      location.hash = 'keys'
                    }}
                  >
                    <KeyRound className="mx-0.5 text-muted-foreground" />
                    Manage keys
                  </CommandItem>
                </CommandGroup>
              </CommandList>
            </Command>
          )}
        </Swap>
      </PopoverContent>
    </Popover>
  )
}
