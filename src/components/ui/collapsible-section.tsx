"use client"

import React, { useEffect, useRef, useState } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { cn } from "@/lib/utils"

// Blender-grade critically damped expo-out curve: fast ignition, silky hydraulic settle, zero bounce
export const BLENDER_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1]

interface CollapsibleSectionProps {
  open: boolean
  children: React.ReactNode
  className?: string
  innerClassName?: string
}

/**
 * Hydraulic vertical collapse container.
 * Put top/bottom spacing in `innerClassName` (not parent `space-y-*`) so margin
 * collapses smoothly to 0px with zero snap or leftover gap.
 */
export function CollapsibleSection({
  open,
  children,
  className,
  innerClassName,
}: CollapsibleSectionProps) {
  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          key="collapsible-section"
          initial={{ height: 0, opacity: 0, y: -6, scale: 0.985 }}
          animate={{ height: "auto", opacity: 1, y: 0, scale: 1 }}
          exit={{ height: 0, opacity: 0, y: -6, scale: 0.985 }}
          transition={{
            height: { duration: 0.78, ease: BLENDER_EASE },
            opacity: { duration: 0.44, ease: "easeOut" },
            y: { duration: 0.74, ease: BLENDER_EASE },
            scale: { duration: 0.74, ease: BLENDER_EASE },
          }}
          style={{ transformOrigin: "top center", willChange: "height, opacity, transform" }}
          className={cn("overflow-hidden", className)}
        >
          <div className={innerClassName}>{children}</div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

interface AnimatedHeightProps {
  children: React.ReactNode
  className?: string
}

/**
 * Smoothly morphs container height via ResizeObserver when inner content
 * changes dimensions (e.g. Graph <-> Calendar swap or What-If footer expand).
 */
export function AnimatedHeight({ children, className }: AnimatedHeightProps) {
  const innerRef = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState<number | "auto">("auto")
  const hasMeasuredRef = useRef(false)

  useEffect(() => {
    const el = innerRef.current
    if (!el) return

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const nextH = Math.ceil(entry.contentRect.height)
        if (nextH > 0) {
          setHeight(nextH)
          hasMeasuredRef.current = true
        }
      }
    })

    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  return (
    <motion.div
      animate={{ height }}
      transition={
        hasMeasuredRef.current
          ? { duration: 0.78, ease: BLENDER_EASE }
          : { duration: 0 }
      }
      style={{ willChange: "height" }}
      className={cn("overflow-hidden w-full", className)}
    >
      <div ref={innerRef} className="w-full">
        {children}
      </div>
    </motion.div>
  )
}
