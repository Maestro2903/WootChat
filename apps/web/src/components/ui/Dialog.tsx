"use client"

import * as React from "react"
import { createPortal } from "react-dom"
import { cn } from "@/lib/utils"
import { X } from "lucide-react"

// ─── Size Variants ────────────────────────────────────────────────────────────
const SIZE_CLASSES = {
  sm: "max-w-[480px]",
  md: "max-w-[640px]",
  lg: "max-w-[900px]",
} as const

type DialogSize = keyof typeof SIZE_CLASSES

// ─── Dialog (root) ────────────────────────────────────────────────────────────
export function Dialog({
  open,
  onOpenChange,
  children,
  className,
  size = "md",
}: {
  open?: boolean
  onOpenChange?: (open: boolean) => void
  children: React.ReactNode
  className?: string
  size?: DialogSize
}) {
  const [mounted, setMounted] = React.useState(false)

  React.useEffect(() => { setMounted(true) }, [])

  // ESC key
  React.useEffect(() => {
    if (!open) return
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onOpenChange?.(false)
    }
    document.addEventListener("keydown", handler)
    return () => document.removeEventListener("keydown", handler)
  }, [open, onOpenChange])

  // Lock body scroll
  React.useEffect(() => {
    if (open) {
      document.body.style.overflow = "hidden"
    } else {
      document.body.style.overflow = ""
    }
    return () => { document.body.style.overflow = "" }
  }, [open])

  if (!open || !mounted) return null

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto px-4 py-8 sm:items-center sm:py-8"
      role="dialog"
      aria-modal="true"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-sm"
        onClick={() => onOpenChange?.(false)}
        aria-hidden="true"
      />
      {/* Panel wrapper — size controlled here */}
      <div className={cn("relative z-50 w-full", SIZE_CLASSES[size], className)}>
        {children}
      </div>
    </div>,
    document.body
  )
}

// ─── DialogContent ────────────────────────────────────────────────────────────
export function DialogContent({
  className,
  children,
  onClose,
  style,
}: React.HTMLAttributes<HTMLDivElement> & { onClose?: () => void }) {
  return (
    <div
      className={cn(
        "relative w-full flex flex-col max-h-[90vh]",
        "bg-white border border-[#E5E7EB] rounded-xl",
        "shadow-[0_20px_60px_rgba(0,0,0,0.18)]",
        "animate-fade-in overflow-hidden",
        className
      )}
      style={style}
    >
      {/* Close button */}
      {onClose && (
        <button
          onClick={onClose}
          aria-label="Close dialog"
          className="absolute right-4 top-4 z-10 rounded-md p-1.5 text-[#9CA3AF] hover:text-[#374151] hover:bg-[#F3F4F6] transition-colors focus-visible:outline-none"
        >
          <X className="h-4 w-4" />
        </button>
      )}
      {children}
    </div>
  )
}

// ─── DialogHeader ─────────────────────────────────────────────────────────────
export function DialogHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("flex flex-col gap-1 px-6 pt-6 pb-4", className)}
      {...props}
    />
  )
}

// ─── DialogBody ───────────────────────────────────────────────────────────────
// Optional wrapper for scrollable content. Use when content may overflow.
export function DialogBody({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("px-6 flex-1 overflow-y-auto", className)}
      {...props}
    />
  )
}

// ─── DialogFooter ─────────────────────────────────────────────────────────────
export function DialogFooter({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "flex items-center justify-end gap-2",
        "px-6 py-4 mt-0 border-t border-[#E5E7EB]",
        "bg-[#FAFAFA]",
        className
      )}
      {...props}
    />
  )
}

// ─── DialogTitle ──────────────────────────────────────────────────────────────
export function DialogTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h2
      className={cn("text-[17px] font-semibold text-[#111827] leading-tight", className)}
      {...props}
    />
  )
}

// ─── DialogDescription ────────────────────────────────────────────────────────
export function DialogDescription({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p
      className={cn("text-[13px] leading-5 text-[#6B7280]", className)}
      {...props}
    />
  )
}

// ─── FormField — standard labeled field wrapper ───────────────────────────────
export function FormField({
  label,
  required,
  className,
  children,
}: {
  label: string
  required?: boolean
  className?: string
  children: React.ReactNode
}) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label className="text-xs font-medium text-[#6B7280] uppercase tracking-wide">
        {label}
        {required && <span className="text-red-500 ml-0.5" aria-hidden="true">*</span>}
      </label>
      {children}
    </div>
  )
}

// ─── FormSection — divides a form into labelled groups ───────────────────────
export function FormSection({
  title,
  className,
  children,
}: {
  title?: string
  className?: string
  children: React.ReactNode
}) {
  return (
    <div className={cn("space-y-4", title && "pt-2", className)}>
      {title && (
        <div className="flex items-center gap-3">
          <span className="text-[11px] font-semibold text-[#9CA3AF] uppercase tracking-widest whitespace-nowrap">
            {title}
          </span>
          <div className="flex-1 h-px bg-[#E5E7EB]" />
        </div>
      )}
      {children}
    </div>
  )
}
