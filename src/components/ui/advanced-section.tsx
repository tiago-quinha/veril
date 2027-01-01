"use client"

import { t as tr } from "@/lib/i18n"
import * as React from "react"
import { motion, AnimatePresence } from "framer-motion"
import { ChevronDown } from "lucide-react"
import { cn } from "@/lib/utils"

interface AdvancedSectionProps {
  /** Optional subtitle shown next to "Advanced" when collapsed */
  hint?: string
  /** Optional label override (default: "Advanced") */
  label?: string
  /** Start expanded (default: false) */
  defaultOpen?: boolean
  className?: string
  children: React.ReactNode
}

/**
 * Clean collapsible "Advanced" drawer placed at the bottom of Settings tabs
 * to keep power-user / developer controls tucked neatly out of the primary flow.
 */
export function AdvancedSection({
  hint,
  label = tr("Advanced"),
  defaultOpen = false,
  className,
  children,
}: AdvancedSectionProps) {
  const [open, setOpen] = React.useState(defaultOpen)

  return (
    <div className={cn("pt-2 border-t border-border/50 dark:border-white/[0.08]", className)}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-2 py-2 px-1 text-left rounded-lg hover:bg-foreground/[0.03] dark:hover:bg-white/[0.03] transition-colors cursor-pointer select-none group"
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-sans font-semibold text-muted-foreground group-hover:text-foreground transition-colors">
            {label}
          </span>
          {hint && !open && (
            <span className="text-[11px] font-sans text-muted-foreground/60 truncate">
              · {hint}
            </span>
          )}
        </div>
        <ChevronDown
          className={cn(
            "h-4 w-4 text-muted-foreground/70 group-hover:text-foreground transition-transform duration-200 shrink-0",
            open && "rotate-180"
          )}
        />
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden"
          >
            <div className="pt-2.5 pb-1 space-y-3">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
