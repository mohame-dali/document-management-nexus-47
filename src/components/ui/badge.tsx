import * as React from"react"
import { cva, type VariantProps } from"class-variance-authority"

import { cn } from"@/lib/utils"

const badgeVariants = cva(
"inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold tabular-nums transition-colors duration-200 focus:outline-none focus:ring-[3px] focus:ring-primary focus:ring-offset-2",
  {
    variants: {
      variant: {
        default:
"border-transparent bg-primary text-white hover:bg-primary-dark",
        secondary:
"border-slate-300 bg-slate-200 text-slate-900 hover:bg-slate-300",
        destructive:
"border-red-300 bg-red-100 text-red-900 hover:bg-red-200",
        success:
"border-emerald-300 bg-emerald-100 text-emerald-900 hover:bg-emerald-200",
        warning:
"border-amber-300 bg-amber-100 text-amber-900 hover:bg-amber-200",
        info:
"border-blue-300 bg-blue-100 text-blue-950 hover:bg-blue-200",
        soft:
"border-slate-300 bg-slate-100 text-slate-900 hover:bg-slate-200",
        outline:
"border-slate-400 bg-card text-slate-950",
      },
    },
    defaultVariants: {
      variant:"default",
    },
  }
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <div className={cn(badgeVariants({ variant }), className)} {...props} />
  )
}

export { Badge, badgeVariants }
