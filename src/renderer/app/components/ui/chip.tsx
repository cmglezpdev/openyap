import { XIcon } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'

// A value that can be removed, such as an active filter.
function Chip({
  children,
  removeLabel,
  onRemove,
  ...props
}: Omit<React.ComponentProps<typeof Badge>, 'variant'> & {
  removeLabel: string
  onRemove: () => void
}) {
  return (
    <Badge data-slot="chip" variant="chip" {...props}>
      {children}
      <Button
        variant="ghost"
        size="icon-2xs"
        aria-label={removeLabel}
        onClick={onRemove}
      >
        <XIcon />
      </Button>
    </Badge>
  )
}

export { Chip }
