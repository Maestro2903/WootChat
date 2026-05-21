import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

const badgeVariants = cva(
  "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors",
  {
    variants: {
      variant: {
        default:
          "bg-[var(--foreground)] text-[var(--card-foreground)]",
        secondary:
          "bg-[var(--muted)] text-[var(--muted-foreground)]",
        destructive:
          "bg-red-500/10 text-red-500",
        outline:
          "border border-[var(--border)] text-[var(--foreground)] bg-[var(--card)]",
        success:
          "bg-[#dcfce7] text-[#16a34a]",
        warning:
          "bg-[#fef3c7] text-[#d97706]",
        info:
          "bg-[#dbeafe] text-[#2563eb]",
        accent:
          "bg-[var(--primary-subtle)] text-[var(--primary)]",
      },
    },
    defaultVariants: {
      variant: "default",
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
