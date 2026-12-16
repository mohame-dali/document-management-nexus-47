import * as React from"react"

import { cn } from"@/lib/utils"

const Table = React.forwardRef<
  HTMLTableElement,
  React.HTMLAttributes<HTMLTableElement>
>(({ className, ...props }, ref) => (
  <div className="relative w-full overflow-x-auto custom-scrollbar">
    <table
      ref={ref}
      className={cn("w-full caption-bottom border-collapse text-xs xl:text-sm", className)}
      {...props}
    />
  </div>
))
Table.displayName ="Table"

const TableHeader = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => (
  <thead
    ref={ref}
    className={cn(
"[&_tr]:border-b [&_tr]:border-slate-300 bg-slate-200",
      className
    )}
    {...props}
  />
))
TableHeader.displayName ="TableHeader"

const TableBody = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => (
  <tbody
    ref={ref}
    className={cn("[&_tr:last-child]:border-0", className)}
    {...props}
  />
))
TableBody.displayName ="TableBody"

const TableFooter = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => (
  <tfoot
    ref={ref}
    className={cn(
"border-t border-border bg-secondary font-semibold text-foreground [&>tr]:last:border-b-0",
      className
    )}
    {...props}
  />
))
TableFooter.displayName ="TableFooter"

const TableRow = React.forwardRef<
  HTMLTableRowElement,
  React.HTMLAttributes<HTMLTableRowElement>
>(({ className, ...props }, ref) => (
  <tr
    ref={ref}
    className={cn(
"border-b border-slate-300 odd:bg-card even:bg-slate-50 transition-colors duration-150 hover:bg-blue-50 data-[state=selected]:bg-primary-light",
      className
    )}
    {...props}
  />
))
TableRow.displayName ="TableRow"

const TableHead = React.forwardRef<
  HTMLTableCellElement,
  React.ThHTMLAttributes<HTMLTableCellElement>
>(({ className, ...props }, ref) => (
  <th
    ref={ref}
    className={cn(
"h-10 xl:h-11 px-2.5 py-2 xl:px-4 xl:py-3 text-start align-middle font-bold text-xs xl:text-sm text-foreground bg-slate-200 tabular-nums [&:has([role=checkbox])]:pe-0",
      className
    )}
    {...props}
  />
))
TableHead.displayName ="TableHead"

const TableCell = React.forwardRef<
  HTMLTableCellElement,
  React.TdHTMLAttributes<HTMLTableCellElement>
>(({ className, ...props }, ref) => (
  <td
    ref={ref}
    className={cn(
"px-2.5 py-2 xl:px-4 xl:py-3 align-middle text-xs xl:text-sm text-foreground tabular-nums [&:has([role=checkbox])]:pe-0",
      className
    )}
    {...props}
  />
))
TableCell.displayName ="TableCell"

const TableCaption = React.forwardRef<
  HTMLTableCaptionElement,
  React.HTMLAttributes<HTMLTableCaptionElement>
>(({ className, ...props }, ref) => (
  <caption
    ref={ref}
    className={cn("mt-4 text-sm text-muted-foreground", className)}
    {...props}
  />
))
TableCaption.displayName ="TableCaption"

export {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
  TableCaption,
}
