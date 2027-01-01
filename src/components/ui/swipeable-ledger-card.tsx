"use client"

import React, { useRef } from "react"
import { VerilAIAvatar } from "@/components/ui/veril-ai-avatar"
import { cn } from "@/lib/utils"
import { t as tr } from "@/lib/i18n"

interface SwipeableLedgerCardProps {
  children: React.ReactNode
  onSwipeRightToAI: () => void
  className?: string
  onClick?: () => void
}

const TRIGGER_THRESHOLD = 64
const MAX_PULL = 104

/**
 * 120fps Swipe-Right-to-AI row wrapper for mobile Ledger cards.
 * Uses direct-DOM GPU `translate3d` during touch/pointer drag (0 React re-renders while dragging),
 * isolates horizontal gestures from SwipeCycleWrapper via `data-no-swipe="true"`,
 * and yields immediately to vertical scrolling whenever |dy| > |dx|.
 */
export function SwipeableLedgerCard({
  children,
  onSwipeRightToAI,
  className,
  onClick,
}: SwipeableLedgerCardProps) {
  const cardRef = useRef<HTMLDivElement>(null)
  const pillRef = useRef<HTMLDivElement>(null)
  const startRef = useRef<{ x: number; y: number } | null>(null)
  const lockedAxisRef = useRef<"x" | "y" | null>(null)
  const offsetRef = useRef(0)
  const didBuzzRef = useRef(false)
  const didSwipeRef = useRef(false)
  const activePointerIdRef = useRef<number | null>(null)

  const applyTransform = (dx: number, animate = false) => {
    const el = cardRef.current
    const pill = pillRef.current
    if (el) {
      el.style.transition = animate ? "transform 260ms cubic-bezier(0.22, 1, 0.36, 1)" : "none"
      el.style.transform = dx > 0 ? `translate3d(${dx}px, 0, 0)` : "translate3d(0, 0, 0)"
    }
    if (pill) {
      const progress = Math.min(1, dx / TRIGGER_THRESHOLD)
      pill.style.transition = animate ? "opacity 220ms ease, transform 220ms ease" : "none"
      pill.style.opacity = String(progress)
      pill.style.transform = `scale(${0.86 + 0.14 * progress})`
    }
  }

  const startDrag = (clientX: number, clientY: number) => {
    startRef.current = { x: clientX, y: clientY }
    lockedAxisRef.current = null
    offsetRef.current = 0
    didBuzzRef.current = false
    didSwipeRef.current = false
  }

  const moveDrag = (clientX: number, clientY: number): boolean => {
    const start = startRef.current
    if (!start) return false
    const dx = clientX - start.x
    const dy = clientY - start.y

    if (!lockedAxisRef.current) {
      if (Math.abs(dy) > 8 && Math.abs(dy) >= Math.abs(dx)) {
        lockedAxisRef.current = "y"
        return false
      }
      if (dx > 8 && Math.abs(dx) > Math.abs(dy) * 1.15) {
        lockedAxisRef.current = "x"
      } else {
        return false
      }
    }

    if (lockedAxisRef.current !== "x") return false

    const clamped =
      dx <= 0
        ? 0
        : dx <= TRIGGER_THRESHOLD
        ? dx
        : Math.min(MAX_PULL, TRIGGER_THRESHOLD + (dx - TRIGGER_THRESHOLD) * 0.38)

    offsetRef.current = clamped
    applyTransform(clamped, false)

    if (clamped >= TRIGGER_THRESHOLD && !didBuzzRef.current) {
      didBuzzRef.current = true
      try {
        if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
          navigator.vibrate(10)
        }
      } catch {}
    } else if (clamped < TRIGGER_THRESHOLD - 8 && didBuzzRef.current) {
      didBuzzRef.current = false
    }

    return true
  }

  const endDrag = () => {
    const finalOffset = offsetRef.current
    startRef.current = null
    lockedAxisRef.current = null
    activePointerIdRef.current = null
    offsetRef.current = 0
    applyTransform(0, true)
    // Only a real pull cancels the tap: a finger that slid a few pixels still meant to open the row.
    didSwipeRef.current = finalOffset >= 24

    if (finalOffset >= TRIGGER_THRESHOLD) {
      onSwipeRightToAI()
    }
  }

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return
    const t = e.touches[0]
    startDrag(t.clientX, t.clientY)
  }

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return
    const t = e.touches[0]
    if (moveDrag(t.clientX, t.clientY)) {
      e.stopPropagation()
    }
  }

  const handlePointerDown = (e: React.PointerEvent) => {
    // Touch is handled natively by TouchEvents; PointerEvents enable desktop/mobile-emulator drag too
    if (e.pointerType === "touch" || e.button !== 0) return
    activePointerIdRef.current = e.pointerId
    startDrag(e.clientX, e.clientY)
  }

  const handlePointerMove = (e: React.PointerEvent) => {
    if (e.pointerType === "touch" || activePointerIdRef.current !== e.pointerId) return
    if (moveDrag(e.clientX, e.clientY)) {
      e.stopPropagation()
    }
  }

  const handlePointerUp = (e: React.PointerEvent) => {
    if (e.pointerType === "touch" || activePointerIdRef.current !== e.pointerId) return
    endDrag()
  }

  return (
    <div data-no-swipe="true" className="relative overflow-hidden rounded-[10px] touch-pan-y select-none">
      {/* Revealed AI Action Backing */}
      <div className="absolute inset-0 flex items-center justify-start pl-3.5 bg-emerald-500/12 dark:bg-emerald-500/15 border border-emerald-500/30 rounded-[10px] pointer-events-none">
        <div
          ref={pillRef}
          style={{ opacity: 0, transform: "scale(0.86)" }}
          className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-mono text-[10px] font-bold uppercase tracking-wider"
        >
          <VerilAIAvatar size="xs" />
          <span>{tr("Ask AI")}</span>
        </div>
      </div>

      {/* Foreground Card */}
      <div
        ref={cardRef}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={endDrag}
        onTouchCancel={endDrag}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onClick={() => {
          if (didSwipeRef.current) {
            didSwipeRef.current = false
            return
          }
          onClick?.()
        }}
        className={cn("relative z-10 will-change-transform", className)}
      >
        {children}
      </div>
    </div>
  )
}
