import { toast } from 'sonner'
import type { ComponentProps } from 'react'
import { useSaved } from '@/settings/use-saved'
import { CopyButton } from '@/components/ui/copy-button'

export function CopyText({
  text,
  label,
  ...props
}: Omit<ComponentProps<typeof CopyButton>, 'copied' | 'aria-label' | 'onClick'> & {
  text: string
  label: string
}) {
  const { visible: copied, ping } = useSaved(1500)

  return (
    <CopyButton
      size="icon-2xs"
      {...props}
      copied={copied}
      aria-label={copied ? 'Copied' : label}
      onClick={() => {
        navigator.clipboard.writeText(text).then(
          () => ping(),
          () => toast.error('Could not copy'),
        )
      }}
    />
  )
}
