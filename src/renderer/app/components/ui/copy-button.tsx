import { Check, Copy } from "lucide-react"
import type { ComponentProps } from "react"

import { Button } from "@/components/ui/button"

// The copy icon turns into a check while copied is true.
function CopyButton({
  copied,
  ...props
}: Omit<ComponentProps<typeof Button>, "children" | "className"> & {
  copied: boolean
}) {
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label="Copy"
      data-copied={copied}
      className="grid place-items-center *:[grid-area:1/1] *:transition-[scale,rotate,opacity] *:duration-480 *:ease-pop"
      {...props}
    >
      <Copy
        aria-hidden="true"
        className={copied ? "scale-40 opacity-0" : undefined}
      />
      <Check
        aria-hidden="true"
        className={copied ? undefined : "scale-40 -rotate-12 opacity-0"}
      />
    </Button>
  )
}

export { CopyButton }
