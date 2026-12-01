import { Slider as SliderPrimitive } from '@base-ui/react/slider'
import { cn } from 'cn'

// A number makes one thumb and an array makes one thumb per value. Name every thumb.
function Slider({
  className,
  defaultValue,
  value,
  min = 0,
  getAriaLabel,
  getAriaValueText,
  ...props
}: SliderPrimitive.Root.Props &
  Pick<SliderPrimitive.Thumb.Props, 'getAriaLabel' | 'getAriaValueText'>) {
  const values = value ?? defaultValue ?? min

  return (
    <SliderPrimitive.Root
      data-slot="slider"
      className={cn('w-full', className)}
      defaultValue={defaultValue}
      value={value}
      min={min}
      thumbAlignment="edge"
      {...props}
    >
      <SliderPrimitive.Control className="flex h-5 w-full touch-none items-center select-none data-disabled:opacity-50">
        <SliderPrimitive.Track
          data-slot="slider-track"
          className="relative h-1 w-full rounded-full bg-input"
        >
          <SliderPrimitive.Indicator
            data-slot="slider-range"
            className="h-full rounded-full bg-primary"
          />
          {Array.from(
            { length: Array.isArray(values) ? values.length : 1 },
            (_, index) => (
              <SliderPrimitive.Thumb
                key={index}
                index={index}
                data-slot="slider-thumb"
                getAriaLabel={getAriaLabel}
                getAriaValueText={getAriaValueText}
                className="size-4 rounded-full bg-foreground shadow-thumb transition-[scale,box-shadow] duration-[420ms,160ms] ease-spring hover:shadow-thumb-hover has-focus-visible:shadow-thumb-focus data-dragging:scale-90"
              />
            )
          )}
        </SliderPrimitive.Track>
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  )
}

export { Slider }
