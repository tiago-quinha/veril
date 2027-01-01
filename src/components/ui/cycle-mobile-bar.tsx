"use client"

import { useState, useEffect } from "react"
import { createPortal } from "react-dom"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { triggerHapticImpact } from "@/lib/haptics"
import { ImpactStyle } from "@capacitor/haptics"
import { cn } from "@/lib/utils"
import { t as tr, cycleText } from "@/lib/i18n"
import { afterPaint, CYCLE_PEEK_EVENT } from "@/lib/after-paint"

interface CycleMobileBarProps {
  cycles: { id: string; label: string }[]
  currentCycleId: string
  route: string
  onCycleChange?: (newCycleId: string) => void
  className?: string
  visible?: boolean
}

/** Width of one label in the strip: the neighbours peek in on both sides and fade out. */
const ITEM = 124

export function CycleMobileBar({
  cycles,
  currentCycleId,
  onCycleChange,
  className,
  visible = true,
}: CycleMobileBarProps) {
  // The strip moves as soon as the finger asks; the screen recalculates right after.
  const [peek, setPeek] = useState<string | null>(null)
  useEffect(() => setPeek(null), [currentCycleId])
  useEffect(() => {
    const onPeek = (e: Event) => setPeek((e as CustomEvent<string>).detail)
    window.addEventListener(CYCLE_PEEK_EVENT, onPeek)
    return () => window.removeEventListener(CYCLE_PEEK_EVENT, onPeek)
  }, [])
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

  const found = cycles.findIndex((c) => c.id === (peek ?? currentCycleId))
  const currentIndex = found >= 0 ? found : 0

  const canPrev = currentIndex < cycles.length - 1
  const canNext = currentIndex > 0

  const navigateToCycleIndex = (targetIndex: number) => {
    if (targetIndex >= 0 && targetIndex < cycles.length && targetIndex !== currentIndex) {
      const targetId = cycles[targetIndex].id
      window.dispatchEvent(new CustomEvent(CYCLE_PEEK_EVENT, { detail: targetId }))
      triggerHapticImpact(ImpactStyle.Light)
      afterPaint(() => onCycleChange?.(targetId))
    }
  }

  // Oldest on the left, newest on the right
  const chronologicalCycles = [...cycles].reverse()
  const activeChronologicalIndex = cycles.length - 1 - currentIndex

  return createPortal(
    <div
      data-cycle-bar="true"
      data-cycle-visible={visible ? "true" : "false"}
      data-no-swipe="true"
      onTouchStart={(e) => e.stopPropagation()}
      aria-hidden={!visible}
      className={cn(
        "cycle-mobile-bar h-9 w-full select-none",
        !visible && "pointer-events-none",
        className
      )}
    >
      <div className="h-9 px-2 flex items-center justify-between gap-0">
          {/* Left arrow */}
          <button
            type="button"
            onClick={() => navigateToCycleIndex(currentIndex + 1)}
            disabled={!canPrev || !visible}
            className="h-7 w-7 flex items-center justify-center text-muted-foreground hover:text-foreground active:scale-90 transition-all disabled:opacity-20 disabled:active:scale-100 shrink-0 cursor-pointer"
            aria-label={tr("Previous (older) paycheck cycle")}
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>

          {/* Carousel of cycles, faded at the edges */}
          <div
            className="relative h-full min-w-0 flex-1 overflow-hidden"
            style={{
              maskImage: "linear-gradient(to right, transparent, black 30%, black 70%, transparent)",
              WebkitMaskImage: "linear-gradient(to right, transparent, black 30%, black 70%, transparent)",
            }}
          >
            <div
              className="absolute inset-y-0 left-1/2 flex transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform motion-reduce:transition-none"
              style={{ transform: `translate3d(${-(activeChronologicalIndex + 0.5) * ITEM}px, 0, 0)` }}
            >
              {chronologicalCycles.map((c, chronoIdx) => {
                const isActive = chronoIdx === activeChronologicalIndex
                return (
                  <button
                    key={c.id}
                    type="button"
                    tabIndex={Math.abs(chronoIdx - activeChronologicalIndex) > 1 ? -1 : 0}
                    onClick={() => navigateToCycleIndex(cycles.length - 1 - chronoIdx)}
                    style={{ width: ITEM }}
                    className={cn(
                      "shrink-0 cursor-pointer whitespace-nowrap text-center text-[10px] font-mono font-bold uppercase tracking-tight transition-[opacity,transform] duration-300",
                      isActive ? "text-foreground" : "text-foreground opacity-40 scale-90"
                    )}
                    aria-current={isActive ? "true" : undefined}
                    aria-label={tr("Switch to {label}", { label: cycleText(c.label) })}
                  >
                    {cycleText(c.label)}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Right arrow */}
          <button
            type="button"
            onClick={() => navigateToCycleIndex(currentIndex - 1)}
            disabled={!canNext || !visible}
            className="h-7 w-7 flex items-center justify-center text-muted-foreground hover:text-foreground active:scale-90 transition-all disabled:opacity-20 disabled:active:scale-100 shrink-0 cursor-pointer"
            aria-label={tr("Next (newer) paycheck cycle")}
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
      </div>
    </div>,
    portalSlot
  )
}

CycleMobileBar.displayName = "CycleMobileBar"
