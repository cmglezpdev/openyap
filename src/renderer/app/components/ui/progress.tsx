import { Progress as ProgressPrimitive } from '@base-ui/react/progress'

export function Progress(props: ProgressPrimitive.Root.Props) {
  return (
    <ProgressPrimitive.Root {...props} data-slot="progress" className="w-full">
      <ProgressPrimitive.Track className="h-1 w-full overflow-hidden rounded-full bg-input">
        <ProgressPrimitive.Indicator className="h-full rounded-full bg-primary transition-[width] motion-reduce:transition-none" />
      </ProgressPrimitive.Track>
    </ProgressPrimitive.Root>
  )
}
