import * as React from"react"
import { cn } from"@/lib/utils"

export interface EmptyStateProps extends React.HTMLAttributes<HTMLDivElement> {
  icon?: React.ReactNode
  title: string
  description?: string
  action?: React.ReactNode
}

const EmptyState = React.forwardRef<HTMLDivElement, EmptyStateProps>(
  ({ icon, title, description, action, className, ...props }, ref) => {
    return (
      <div
        ref={ref}
        className={cn(
"flex flex-col items-center justify-center rounded-lg border border-slate-300 bg-white px-6 py-10 text-center",
          className
        )}
        {...props}
      >
        {icon && (
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-lg border border-slate-300 bg-slate-100 text-primary-dark">
            {icon}
          </div>
        )}
        <h3 className="text-base sm:text-lg font-bold text-slate-950">
          {title}
        </h3>
        {description && (
          <p className="mt-1.5 max-w-md text-sm text-slate-800 leading-relaxed">
            {description}
          </p>
        )}
        {action && <div className="mt-5 flex items-center justify-center gap-3">{action}</div>}
      </div>
    )
  }
)
EmptyState.displayName ="EmptyState"

export { EmptyState }
