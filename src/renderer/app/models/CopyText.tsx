import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import type { ComponentProps } from 'react'
import { CopyButton } from '@/components/ui/copy-button'

// The app window has no clipboard permission. This event is the write of a user's own copy.
function copyText(text: string): boolean {
  let copied = false

  const write = (event: ClipboardEvent) => {
    event.clipboardData?.setData('text/plain', text)
    event.preventDefault()
    copied = true
  }

  document.addEventListener('copy', write, true)
  document.execCommand('copy')
  document.removeEventListener('copy', write, true)

  return copied
}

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

    const timer = setTimeout(() => setCopied(false), 1600)

    return () => clearTimeout(timer)
  }, [copied])

  return (
    <CopyButton
      size="icon-2xs"
      {...props}
      copied={copied}
      aria-label={label}
      onClick={() => {
        if (copyText(text)) setCopied(true)
        else toast.error('Could not copy')
      }}
    />
  )
}
