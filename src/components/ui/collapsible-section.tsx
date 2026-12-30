"use client"

import React from "react"
import { cn } from "@/lib/utils"

// Critically damped expo-out curve: fast ignition, silky settle, zero bounce
export const BLENDER_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1]

interface CollapsibleSectionProps {
  open: boolean
  children: React.ReactNode
  className?: string
  innerClassName?: string
}

/**
 * Lightweight native-CSS Grid collapse container.
 * Avoids JS Framer Motion `height: "auto"` per-frame layout thrashing on Android WebView.
 */
export function CollapsibleSection({
  open,
  children,
  className,
  innerClassName,
}: CollapsibleSectionProps) {
  return (
    <div
      aria-hidden={!open}
      className={cn(
        "grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
        open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0 pointer-events-none",
        className
      )}
    >
      <div className="overflow-hidden min-h-0">
        <div
          className={cn(
            "transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
            open ? "translate-y-0" : "-translate-y-1.5",
            innerClassName
          )}
        >
          {children}
        </div>
      </div>
    </div>
  )
}

interface AnimatedHeightProps {
  children: React.ReactNode
  className?: string
}

/**
 * Zero-reflow container wrapper (replaces legacy ResizeObserver height animation
 * that caused 120Hz layout thrashing on mobile WebViews).
 */
export function AnimatedHeight({ children, className }: AnimatedHeightProps) {
  return <div className={cn("w-full", className)}>{children}</div>
}
