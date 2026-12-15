
import * as React from"react"

import { cn } from"@/lib/utils"

export type TextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement>;

const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, ...props }, ref) => {
    return (
      <textarea
        className={cn(
"flex min-h-[88px] w-full rounded border border-input bg-card px-3.5 py-2.5 text-[15px] font-medium text-foreground shadow-subtle transition-colors duration-200 placeholder:font-normal placeholder:text-slate-600 hover:border-slate-500 focus-visible:outline-none focus-visible:border-primary-dark focus-visible:ring-[3px] focus-visible:ring-primary/30 disabled:cursor-not-allowed disabled:opacity-65 disabled:bg-secondary disabled:text-muted-foreground",
          className
        )}
        ref={ref}
        {...props}
      />
    )
  }
)
Textarea.displayName ="Textarea"

export { Textarea }
