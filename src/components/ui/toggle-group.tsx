"use client"

import * as React from "react"
import { ToggleGroup as Primitive } from "radix-ui"
import { cn } from "@/lib/utils"

function ToggleGroup({ className, ...props }: React.ComponentProps<typeof Primitive.Root>) {
  return (
    <Primitive.Root
      data-slot="toggle-group"
      className={cn("flex w-full items-stretch overflow-hidden rounded-md border border-input bg-background shadow-xs", className)}
      {...props}
    />
  )
}

function ToggleGroupItem({ className, ...props }: React.ComponentProps<typeof Primitive.Item>) {
  return (
    <Primitive.Item
      data-slot="toggle-group-item"
      className={cn(
        "min-w-0 flex-1 truncate border-r border-input px-1 py-2 text-xs transition-colors outline-none last:border-r-0 hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[state=on]:bg-primary data-[state=on]:font-semibold data-[state=on]:text-primary-foreground data-[state=on]:hover:bg-primary/90",
        className
      )}
      {...props}
    />
  )
}

export { ToggleGroup, ToggleGroupItem }
