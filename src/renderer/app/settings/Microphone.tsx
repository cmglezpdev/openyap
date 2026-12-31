import { useCallback, useEffect, useRef, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import type { Microphone as MicrophoneChoice } from '@shared/microphone'
import { listMicrophones } from '@renderer/microphone/microphone'
import type { MicrophoneList } from '@renderer/microphone/microphone'
import { Button } from '@/components/ui/button'
import { ItemGroup } from '@/components/ui/item'
import { OptionSelect } from '@/components/ui/option-select'
import { Saved, SettingsRow, SettingsSection } from '@/components/ui/settings'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useSettings } from '@/settings/settings-context'
import { useSaved } from './use-saved'

// A saved microphone name is never empty, so no device can share this value.
const systemDefault = ''

function useMicrophones() {
  const [list, setList] = useState<MicrophoneList | null>(null)
  const run = useRef(0)

  const refresh = useCallback(async () => {
    const current = ++run.current
    const next = await listMicrophones()

    if (current === run.current) setList(next)
  }, [])

  useEffect(() => {
    void refresh()
    navigator.mediaDevices.addEventListener('devicechange', refresh)

    return () => navigator.mediaDevices.removeEventListener('devicechange', refresh)
  }, [refresh])

  return { list, refresh }
}

export function Microphone({ microphone }: { microphone: MicrophoneChoice }) {
  const settings = useSettings()
  const { list, refresh } = useMicrophones()
  const saved = useSaved()

  const names = list?.names ?? []
  const unlisted = microphone !== null && !names.includes(microphone)
  const disconnected = unlisted && list?.named === true
  const noInput = list?.named === true && names.length === 0

  let description = 'The microphone OpenYap records from.'

  if (noInput) description = 'No microphone is connected.'
  else if (disconnected)
    description = 'Not connected. OpenYap uses the system default until it is back.'

  async function choose(value: string) {
    const next = value === systemDefault ? null : value

    if (next === microphone) return

    const reply = await settings.save(
      () => window.openyapApp.saveMicrophone({ microphone: next }),
      'Could not save the microphone',
    )

    if (reply.ok) saved.ping()
    else toast.error(reply.error)
  }

  return (
    <SettingsSection title="Microphone">
      <ItemGroup>
        <SettingsRow
          title="Input device"
          description={description}
          saved={<Saved visible={saved.visible} />}
          control={
            <>
              <OptionSelect
                label="Input device"
                className="max-w-80"
                align="end"
                options={[
                  {
                    value: systemDefault,
                    label: list?.systemDefault
                      ? `System default (${list.systemDefault})`
                      : 'System default',
                  },
                  ...names.map((name) => ({ value: name, label: name })),
                  ...(unlisted
                    ? [
                        {
                          value: microphone,
                          label: microphone,
                          hint: disconnected ? 'Not connected' : undefined,
                        },
                      ]
                    : []),
                ]}
                value={microphone ?? systemDefault}
                onValueChange={(value) => {
                  void choose(value)
                }}
              />
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Refresh microphones"
                      onClick={() => {
                        void refresh()
                      }}
                    />
                  }
                >
                  <RefreshCw />
                </TooltipTrigger>
                <TooltipContent>Refresh microphones</TooltipContent>
              </Tooltip>
            </>
          }
        />
      </ItemGroup>
    </SettingsSection>
  )
}
