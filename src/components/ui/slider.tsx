import { Slider as Primitive } from "radix-ui"
import { cn } from "@/lib/utils"

type SliderProps = {
  value: number
  min?: number
  max?: number
  step?: number
  disabled?: boolean
  onValueChange(v: number): void
  className?: string
  "aria-label"?: string
}

function Slider({
  value,
  min = 0,
  max = 100,
  step = 1,
  disabled,
  onValueChange,
  className,
  "aria-label": label,
}: SliderProps) {
  return (
    <Primitive.Root
      data-slot="slider"
      value={[value]}
      min={min}
      max={max}
      step={step}
      disabled={disabled}
      onValueChange={(values) => onValueChange(values[0])}
      className={cn(
        "relative flex w-full min-w-0 touch-none select-none items-center data-[disabled]:opacity-50",
        className
      )}
    >
      <Primitive.Track
        data-slot="slider-track"
        className="relative h-1.5 w-full grow overflow-hidden rounded-full bg-secondary"
      >
        <Primitive.Range
          data-slot="slider-range"
          className="absolute h-full bg-primary"
        />
      </Primitive.Track>
      <Primitive.Thumb
        data-slot="slider-thumb"
        aria-label={label}
        className="block size-4 rounded-full border border-primary bg-background shadow-xs transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50"
      />
    </Primitive.Root>
  )
}

export { Slider }
export type { SliderProps }
