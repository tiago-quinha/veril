"use client"

import React, { useRef, useState } from "react"
import { Check, ChevronRight, Loader2 } from "lucide-react"
import { cn } from "@/lib/utils"
import { t as tr } from "@/lib/i18n"

interface SlideToConfirmProps {
  label?: string
  confirmedLabel?: string
  onConfirm: () => Promise<void> | void
  disabled?: boolean
  confirmed?: boolean
  className?: string
}

/**
 * 120fps Drag-to-Confirm Slider (inspired by Sasha AI Trading Agent Slide Interaction).
 * Uses direct-DOM GPU `translate3d` during pointer/touch drag (0 React re-renders while sliding),
 * triggers a subtle haptic pulse at 90% threshold, and morphs smoothly into a confirmed emerald badge.
 */
export function SlideToConfirm({
  label = "Slide to confirm",
  confirmedLabel = "Logged",
  onConfirm,
  disabled = false,
  confirmed = false,
  className,
}: SlideToConfirmProps) {
  const trackRef = useRef<HTMLDivElement>(null)
  const knobRef = useRef<HTMLDivElement>(null)
  const fillRef = useRef<HTMLDivElement>(null)
  const textRef = useRef<HTMLSpanElement>(null)

  const draggingRef = useRef(false)
  const startXRef = useRef(0)
  const maxTravelRef = useRef(1)
  const currentXRef = useRef(0)
  const didBuzzRef = useRef(false)

  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isDone, setIsDone] = useState(confirmed)

  const applyPos = (px: number, animate = false) => {
    const maxT = Math.max(1, maxTravelRef.current)
    const ratio = Math.min(1, Math.max(0, px / maxT))
    if (knobRef.current) {
      knobRef.current.style.transition = animate
        ? "transform 280ms cubic-bezier(0.22, 1, 0.36, 1)"
        : "none"
      knobRef.current.style.transform = `translate3d(${px}px, 0, 0)`
    }
    if (fillRef.current) {
      fillRef.current.style.transition = animate
        ? "transform 280ms cubic-bezier(0.22, 1, 0.36, 1)"
        : "none"
      fillRef.current.style.transform = `scaleX(${Math.max(0.01, ratio)})`
    }
    if (textRef.current) {
      textRef.current.style.transition = animate ? "opacity 220ms ease" : "none"
      textRef.current.style.opacity = String(Math.max(0, 1 - ratio * 1.45))
    }
  }

  const startDrag = (clientX: number) => {
    if (disabled || isSubmitting || isDone) return
    const track = trackRef.current
    const knob = knobRef.current
    if (!track || !knob) return
    const trackRect = track.getBoundingClientRect()
    const knobRect = knob.getBoundingClientRect()
    maxTravelRef.current = Math.max(1, trackRect.width - knobRect.width - 8)
    startXRef.current = clientX - currentXRef.current
    draggingRef.current = true
    didBuzzRef.current = false
  }

  const moveDrag = (clientX: number) => {
    if (!draggingRef.current) return
    const maxT = maxTravelRef.current
    const raw = clientX - startXRef.current
    const clamped = Math.min(maxT, Math.max(0, raw))
    currentXRef.current = clamped
    applyPos(clamped, false)

    if (clamped >= maxT * 0.88 && !didBuzzRef.current) {
      didBuzzRef.current = true
      try {
        if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
          navigator.vibrate(12)
        }
      } catch {}
    } else if (clamped < maxT * 0.82 && didBuzzRef.current) {
      didBuzzRef.current = false
    }
  }

  const endDrag = async () => {
    if (!draggingRef.current) return
    draggingRef.current = false
    const maxT = maxTravelRef.current
    if (currentXRef.current >= maxT * 0.86) {
      applyPos(maxT, true)
      setIsSubmitting(true)
      try {
        await onConfirm()
        setIsDone(true)
      } catch {
        currentXRef.current = 0
        applyPos(0, true)
      } finally {
        setIsSubmitting(false)
      }
    } else {
      currentXRef.current = 0
      applyPos(0, true)
    }
  }

  if (isDone || confirmed) {
    return (
      <div
        className={cn(
          "h-9 w-full rounded-[9px] bg-emerald-500/15 border border-emerald-500/35 text-emerald-600 dark:text-emerald-400 flex items-center justify-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider select-none transition-all duration-300",
          className
        )}
      >
        <Check className="h-3.5 w-3.5 stroke-[2.5]" />
        <span>{confirmedLabel}</span>
      </div>
    )
  }

  return (
    <div
      ref={trackRef}
      onPointerDown={(e) => {
        e.stopPropagation()
        ;(e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId)
        startDrag(e.clientX)
      }}
      onPointerMove={(e) => {
        if (!draggingRef.current) return
        e.stopPropagation()
        moveDrag(e.clientX)
      }}
      onPointerUp={(e) => {
        e.stopPropagation()
        void endDrag()
      }}
      onPointerCancel={() => {
        void endDrag()
      }}
      className={cn(
        "relative h-9 w-full rounded-[9px] bg-foreground/[0.05] dark:bg-white/[0.05] border border-border dark:border-white/[0.12] overflow-hidden select-none touch-none flex items-center px-1 cursor-grab active:cursor-grabbing",
        (disabled || isSubmitting) && "opacity-60 pointer-events-none",
        className
      )}
      role="slider"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={isDone ? 100 : 0}
    >
      {/* Dynamic emerald progress fill */}
      <div
        ref={fillRef}
        style={{ transform: "scaleX(0.01)", transformOrigin: "left center" }}
        className="pointer-events-none absolute inset-0 bg-emerald-500/20"
      />

      {/* Centered prompt label */}
      <span
        ref={textRef}
        className="pointer-events-none absolute inset-0 flex items-center justify-center pl-6 font-mono text-[10px] font-bold uppercase tracking-wider text-muted-foreground"
      >
        {isSubmitting ? tr("Committing...") : label}
      </span>

      {/* Draggable thumb knob */}
      <div
        ref={knobRef}
        className="relative z-10 h-7 w-8 rounded-[6px] bg-foreground text-background shadow-sm flex items-center justify-center shrink-0 will-change-transform"
      >
        {isSubmitting ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <ChevronRight className="h-4 w-4 stroke-[2.5]" />
        )}
      </div>
    </div>
  )
}
