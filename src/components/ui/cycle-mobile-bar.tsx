"use client"

import { useState, useEffect } from "react"
import { createPortal } from "react-dom"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { motion, AnimatePresence } from "framer-motion"
import { triggerHapticImpact } from "@/lib/haptics"
import { ImpactStyle } from "@capacitor/haptics"
import { cn } from "@/lib/utils"

interface CycleMobileBarProps {
  cycles: { id: string; label: string }[]
  currentCycleId: string
  route: string
  onCycleChange?: (newCycleId: string) => void
  className?: string
  visible?: boolean
}

const dotTransition = {
  type: "spring" as const,
  stiffness: 240,
  damping: 24,
  mass: 1,
}

export function CycleMobileBar({
  cycles,
  currentCycleId,
  onCycleChange,
  className,
  visible = true,
}: CycleMobileBarProps) {
  const [direction, setDirection] = useState<number>(0)
  const [portalSlot, setPortalSlot] = useState<HTMLElement | null>(null)

  // Attach cleanly to the unified mobile console's top slot inside Navigation
  useEffect(() => {
    let rafId: number | null = null
    let attempts = 0
    const findSlot = () => {
      const el = document.getElementById("veril-mobile-cycle-slot")
      if (el) {
        setPortalSlot(el)
      } else if (attempts < 20) {
        attempts++
        rafId = requestAnimationFrame(findSlot)
      }
    }
    findSlot()
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId)
    }
  }, [])

  if (!cycles || cycles.length < 2 || !portalSlot) return null

  const currentIndex = cycles.findIndex((c) => c.id === currentCycleId)
  const currentCycle = cycles[currentIndex >= 0 ? currentIndex : 0]

  const canPrev = currentIndex < cycles.length - 1
  const canNext = currentIndex > 0

  const navigateToCycleIndex = (targetIndex: number) => {
    if (targetIndex >= 0 && targetIndex < cycles.length && targetIndex !== currentIndex) {
      const targetCycle = cycles[targetIndex]
      const dir = targetIndex > currentIndex ? 1 : -1
      setDirection(dir)
      triggerHapticImpact(ImpactStyle.Light)
      if (onCycleChange) {
        onCycleChange(targetCycle.id)
      }
    }
  }

  // Dot indicators — chronological order (oldest left, newest right)
  const chronologicalCycles = [...cycles].reverse()
  const activeChronologicalIndex = (cycles.length - 1) - (currentIndex >= 0 ? currentIndex : 0)

  const textVariants = {
    initial: (dir: number) => ({ x: dir > 0 ? -16 : 16, opacity: 0 }),
    animate: { x: 0, opacity: 1, transition: { duration: 0.15, ease: "easeOut" as const } },
    exit: (dir: number) => ({ x: dir > 0 ? 16 : -16, opacity: 0, transition: { duration: 0.12, ease: "easeIn" as const } }),
  }

  return createPortal(
    <AnimatePresence initial={false}>
      {visible && (
        <motion.div
          key="cycle-mobile-bar-docked"
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 36, opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          data-cycle-bar="true"
          data-no-swipe="true"
          onTouchStart={(e) => e.stopPropagation()}
          className={cn(
            "cycle-mobile-bar w-full overflow-hidden border-b border-foreground/[0.07] bg-foreground/[0.02] select-none",
            className
          )}
        >
          <div className="h-9 px-2 flex items-center justify-between gap-0">
            {/* Left arrow */}
            <button
              type="button"
              onClick={() => navigateToCycleIndex(currentIndex + 1)}
              disabled={!canPrev}
              className="h-7 w-7 flex items-center justify-center text-muted-foreground hover:text-foreground active:scale-90 transition-all disabled:opacity-20 disabled:active:scale-100 shrink-0 cursor-pointer"
              aria-label="Previous (older) paycheck cycle"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>

            {/* Center: dots + label */}
            <div className="flex items-center gap-3 min-w-0 flex-1 justify-center overflow-hidden">
              {/* Dots */}
              <div className="flex items-center gap-1 shrink-0">
                {chronologicalCycles.map((c, chronoIdx) => {
                  const originalIndex = (cycles.length - 1) - chronoIdx
                  const isActive = chronoIdx === activeChronologicalIndex
                  return (
                    <motion.button
                      key={c.id}
                      type="button"
                      onClick={() => navigateToCycleIndex(originalIndex)}
                      layout
                      initial={false}
                      className={cn(
                        "cursor-pointer rounded-full border-none focus:outline-none transition-colors",
                        isActive ? "bg-foreground" : "bg-muted-foreground/25 hover:bg-muted-foreground/50"
                      )}
                      animate={{ width: isActive ? 14 : 4, height: 4 }}
                      transition={dotTransition}
                      aria-label={`Switch to ${c.label}`}
                    />
                  )
                })}
              </div>

              {/* Animated label */}
              <div className="relative flex items-center justify-center h-4 overflow-hidden min-w-0 flex-1 max-w-[180px]">
                <AnimatePresence custom={direction} mode="wait">
                  <motion.span
                    key={currentCycle?.id || "cycle-label"}
                    custom={direction}
                    variants={textVariants}
                    initial="initial"
                    animate="animate"
                    exit="exit"
                    className="absolute text-[10px] font-mono font-bold uppercase tracking-tight text-foreground/85 truncate max-w-full text-center whitespace-nowrap"
                  >
                    {currentCycle?.label?.replace("Cycle: ", "") ?? "—"}
                  </motion.span>
                </AnimatePresence>
              </div>
            </div>

            {/* Right arrow */}
            <button
              type="button"
              onClick={() => navigateToCycleIndex(currentIndex - 1)}
              disabled={!canNext}
              className="h-7 w-7 flex items-center justify-center text-muted-foreground hover:text-foreground active:scale-90 transition-all disabled:opacity-20 disabled:active:scale-100 shrink-0 cursor-pointer"
              aria-label="Next (newer) paycheck cycle"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    portalSlot
  )
}

CycleMobileBar.displayName = "CycleMobileBar"
