import * as React from"react"

import { cn } from"@/lib/utils"

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
"flex h-11 w-full rounded border border-input bg-card px-4 py-2 text-[15px] font-medium text-foreground shadow-subtle transition-colors duration-200 file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:font-normal placeholder:text-slate-600 hover:border-slate-500 focus-visible:outline-none focus-visible:border-primary-dark focus-visible:ring-[3px] focus-visible:ring-primary/30 disabled:cursor-not-allowed disabled:opacity-65 disabled:bg-secondary disabled:text-muted-foreground",
          className
        )}
        ref={ref}
        {...props}
      />
    )
  }
)
Input.displayName ="Input"

export { Input }
