import { useLayoutEffect, useRef } from 'react'
import { CircleOff, RefreshCw } from 'lucide-react'
import type { SettingsView } from '@shared/app-ipc'
import { Logo } from '@/components/logo'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardFooter } from '@/components/ui/card'
import { ItemMedia } from '@/components/ui/item'
import { Skeleton } from '@/components/ui/skeleton'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { animate } from '@/lib/motion'
import { CopyText } from '@/components/copy-text'
import { KeyPicker } from './KeyPicker'
import type { CatalogModel } from './catalog'
import { money, monthly, priceLine } from './pricing'
import type { RoleUsage } from './pricing'
import { roles } from './roles'
import type { Role } from './use-role'
import { listBusy } from './use-model-list'
import type { ModelList } from './use-model-list'

function monthText(role: Role['role'], model: CatalogModel, usage: RoleUsage): string | null {
  const cost = monthly(role, model.price, usage.month)

  if (cost !== null) return `${cost === 0 ? 'Free' : money(cost)} for your last 30 days`

  const spent = usage.spent.get(model.id)

  return spent === undefined ? null : `${money(spent)} in your last 30 days`
}

function emptyText({ role, key, config, pending, configKey }: Role): string {
  if (!key) return 'Add a key, then choose a model below.'
  if (pending && config)
    return `Choose one below. Until then OpenYap uses ${config.model}${configKey ? ` with ${configKey.name}` : ''}.`

  return role === 'transcription'
    ? 'Choose one below to dictate.'
    : 'OpenYap pastes the raw transcript until you choose one.'
}

/** The model in use and its key. */
export function ModelHero({
  role,
  settings,
  model,
  list,
  usage,
  refresh,
  pickerOpen,
  onPickerOpenChange,
}: {
  role: Role
  settings: SettingsView
  model: CatalogModel | null
  list: ModelList
  usage: RoleUsage
  refresh: () => void
  pickerOpen: boolean
  onPickerOpenChange: (open: boolean) => void
}) {
  const main = useRef<HTMLDivElement>(null)
  const shown = useRef<string | null | undefined>(undefined)
  const { icon: Icon } = roles[role.role]
  const id = model?.id ?? null
  const month = model && monthText(role.role, model, usage)
  const priced = model && (model.name !== null || list.status === 'ready')
  const off = role.role === 'cleanup' ? 'Turn off cleanup' : 'Remove the model'

  useLayoutEffect(() => {
    const first = shown.current === undefined

    if (shown.current === id) return

    shown.current = id
    if (first || !main.current) return

    const [tile, ...rest] = main.current.children

    if (tile)
      animate(
        tile,
        [
          { scale: 0.7, opacity: 0 },
          { scale: 1, opacity: 1 },
        ],
        {
          duration: 420,
          easing: getComputedStyle(main.current).getPropertyValue('--spring-soft'),
        },
      )

    for (const [index, part] of rest.entries())
      animate(
        part,
        [
          { opacity: 0, transform: 'translateY(8px)', filter: 'blur(3px)' },
          { opacity: 1, transform: 'none', filter: 'none' },
        ],
        { duration: 360, delay: 40 * index, fill: 'backwards' },
      )
  }, [id])

  return (
    <Card role="region" aria-label="In use" size="sm">
      <CardContent>
        <div ref={main} className="group/hero flex items-center gap-3.5">
          {model ? (
            <ItemMedia size="lg">
              <Logo id={model.by.id} className="size-5.5" />
            </ItemMedia>
          ) : (
            <div className="grid size-11 shrink-0 place-items-center rounded-lg text-muted-foreground inset-ring inset-ring-input">
              <Icon className="size-5.5" aria-hidden="true" />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="truncate text-base leading-5.5 font-semibold tracking-tight">
              {model ? model.label : 'No model chosen'}
            </div>
            {model ? (
              <div className="flex items-center gap-1.5">
                <span className="truncate font-mono text-[11.5px] leading-4 text-muted-foreground">
                  {model.id}
                </span>
                <span className="-my-0.5 opacity-0 transition-opacity duration-140 group-focus-within/hero:opacity-100 group-hover/hero:opacity-100">
                  <CopyText text={model.id} label={`Copy ${model.id}`} />
                </span>
              </div>
            ) : (
              <div className="text-muted-foreground">{emptyText(role)}</div>
            )}
          </div>
          {model && (
            <div className="grid shrink-0 justify-items-end whitespace-nowrap tabular-nums">
              {priced ? (
                <span className="font-medium">{priceLine(role.role, model.price)}</span>
              ) : (
                list.status === 'loading' && <Skeleton className="my-1 h-3 w-28" />
              )}
              {month && <span className="text-xs leading-4 text-muted-foreground">{month}</span>}
            </div>
          )}
        </div>
      </CardContent>
      <CardFooter>
        <KeyPicker
          role={role}
          settings={settings}
          open={pickerOpen}
          onOpenChange={onPickerOpenChange}
        />
        <div className="-mr-1.5 ml-auto flex items-center gap-1">
          {role.config && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={off}
                    onClick={() => {
                      void role.remove()
                    }}
                  />
                }
              >
                <CircleOff />
              </TooltipTrigger>
              <TooltipContent>{off}</TooltipContent>
            </Tooltip>
          )}
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Reload the list"
                  onClick={refresh}
                />
              }
            >
              <RefreshCw className={listBusy(list) ? 'animate-spin' : undefined} />
            </TooltipTrigger>
            <TooltipContent>Reload the list</TooltipContent>
          </Tooltip>
        </div>
      </CardFooter>
    </Card>
  )
}
