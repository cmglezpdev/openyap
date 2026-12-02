import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import type { ComponentProps } from 'react'
import { CopyButton } from '@/components/ui/copy-button'

export function CopyText({
  text,
  label,
  ...props
}: Omit<ComponentProps<typeof CopyButton>, 'copied' | 'aria-label' | 'onClick'> & {
  text: string
  label: string
}) {
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return

    const timer = setTimeout(() => setCopied(false), 1500)

    return () => clearTimeout(timer)
  }, [copied])

  return (
    <CopyButton
      size="icon-2xs"
      {...props}
      copied={copied}
      aria-label={copied ? 'Copied' : label}
      onClick={() => {
        navigator.clipboard.writeText(text).then(
          () => setCopied(true),
          () => toast.error('Could not copy'),
        )
      }}
    />
  )
}
