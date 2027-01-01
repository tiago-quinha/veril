"use client"

import React, { useRef, useState, useEffect, useLayoutEffect } from "react"
import { motion, useMotionValue, useTransform, animate } from "framer-motion"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { shouldPreventSwipe } from "@/hooks/useCycleSwipe"
import { cn } from "@/lib/utils"
import { afterPaint, CYCLE_PEEK_EVENT } from "@/lib/after-paint"
import { triggerHapticImpact } from "@/lib/haptics"
import { ImpactStyle } from "@capacitor/haptics"

interface SwipeCycleWrapperProps {
  children: React.ReactNode
  cycles: { id: string; label?: string; startDate?: string; endDate?: string | null }[]
  currentCycleId: string
  route: string // e.g. "/categories", "/budgets", "/portfolio", "/"
  onCycleChange?: (newCycleId: string) => void
  className?: string
  disabled?: boolean
}

/**
 * High-performance edge-activated swipe wrapper with clean centered directional arrows.
 * Employs hardware-accelerated GPU transforms and calibrated spring physics.
 */
export function SwipeCycleWrapper({
  children,
  cycles,
  currentCycleId,
  route,
  onCycleChange,
  className = "",
  disabled = false,
}: SwipeCycleWrapperProps) {
  const liveDragX = useMotionValue(0)
  const [isSwipingState, setIsSwipingState] = useState(false)
  const pageRef = useRef<HTMLDivElement>(null)
  const leavingRef = useRef<{ animation: Animation; from: number; timer: number } | null>(null)

  // GPU-accelerated transforms for directional margin chevron arrows (Zero React re-renders on touchmove)
  const prevArrowOpacity = useTransform(liveDragX, [6, 28], [0, 1])
  const prevArrowScale = useTransform(liveDragX, [6, 28], [0.8, 1])
  const prevArrowX = useTransform(liveDragX, [0, 28], [-14, 0])

  const nextArrowOpacity = useTransform(liveDragX, [-28, -6], [1, 0])
  const nextArrowScale = useTransform(liveDragX, [-28, -6], [1, 0.8])
  const nextArrowX = useTransform(liveDragX, [-28, 0], [0, 14])

  const touchStartX = useRef<number | null>(null)
  const touchStartY = useRef<number | null>(null)
  const isHorizontal = useRef<boolean>(false)
  const isTracking = useRef<boolean>(false)

  const isSwipeEnabled = !disabled && Boolean(cycles && cycles.length >= 2)

  const currentIndex = cycles ? cycles.findIndex((c) => c.id === currentCycleId) : -1
  const canPrev = cycles ? currentIndex < cycles.length - 1 : false // Older cycle (swipe right)
  const canNext = cycles ? currentIndex > 0 : false // Newer cycle (swipe left)

  const prevCycle = canPrev && cycles ? cycles[currentIndex + 1] : null
  const nextCycle = canNext && cycles ? cycles[currentIndex - 1] : null

  // The whole page slides out as soon as a cycle is asked for and the new one slides in when it is
  // ready. Only transform and opacity move, which the phone keeps animating while it recalculates.
  useEffect(() => {
    const onPeek = (e: Event) => {
      const page = pageRef.current
      if (!page?.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
      const target = cycles.findIndex((c) => c.id === (e as CustomEvent<string>).detail)
      leavingRef.current?.animation.cancel()
      window.clearTimeout(leavingRef.current?.timer)
      leavingRef.current = null
      if (target === -1 || target === currentIndex) return
      // Cycles come newest first: a newer one arrives from the right.
      const from = target < currentIndex ? 1 : -1
      const animation = page.animate(
        [{ transform: "translate3d(0,0,0)", opacity: 1 }, { transform: `translate3d(${-from * 35}%,0,0)`, opacity: 0 }],
        { duration: 160, easing: "ease-in", fill: "forwards" },
      )
      // Never leave the page invisible if the change does not happen.
      leavingRef.current = { animation, from, timer: window.setTimeout(() => animation.cancel(), 2000) }
    }
    window.addEventListener(CYCLE_PEEK_EVENT, onPeek)
    return () => window.removeEventListener(CYCLE_PEEK_EVENT, onPeek)
  }, [cycles, currentIndex])

  useLayoutEffect(() => {
    const leaving = leavingRef.current
    if (!leaving) return
    leavingRef.current = null
    window.clearTimeout(leaving.timer)
    leaving.animation.cancel()
    pageRef.current?.animate(
      [{ transform: `translate3d(${leaving.from * 35}%,0,0)`, opacity: 0 }, { transform: "translate3d(0,0,0)", opacity: 1 }],
      { duration: 280, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
    )
  }, [currentCycleId])

  const triggerHaptic = () => {
    triggerHapticImpact(ImpactStyle.Light)
  }

  const handleTouchStart = (e: React.TouchEvent) => {
    if (!isSwipeEnabled || e.touches.length > 1) return

    const target = e.target as HTMLElement | Element | null
    if (shouldPreventSwipe(target)) {
      isTracking.current = false
      touchStartX.current = null
      touchStartY.current = null
      return
    }

    touchStartX.current = e.touches[0].clientX
    touchStartY.current = e.touches[0].clientY
    isHorizontal.current = false
    isTracking.current = true
  }

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!isSwipeEnabled || !isTracking.current || touchStartX.current === null || touchStartY.current === null) return

    const dx = e.touches[0].clientX - touchStartX.current
    const dy = e.touches[0].clientY - touchStartY.current

    if (!isHorizontal.current) {
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.25) {
        isHorizontal.current = true
        setIsSwipingState(true)
      } else if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
        isTracking.current = false
        touchStartX.current = null
        touchStartY.current = null
        setIsSwipingState(false)
        animate(liveDragX, 0, { type: "spring", stiffness: 500, damping: 40 })
        return
      }
    }

    if (isHorizontal.current) {
      // Calibrated rubber-band drag: responsive up to 90px peek (MotionValue only, 0 React re-renders)
      const maxOffset = 90
      const dampedOffset = Math.sign(dx) * Math.min(maxOffset, Math.abs(dx) * 0.55)
      liveDragX.set(dampedOffset)
    }
  }

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!isTracking.current || touchStartX.current === null) {
      setIsSwipingState(false)
      animate(liveDragX, 0, { type: "spring", stiffness: 500, damping: 40 })
      return
    }

    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current
    const dx = endX - touchStartX.current
    const minDistance = 40

    if (Math.abs(dx) >= minDistance && isHorizontal.current) {
      // Swiping left (Next / Newer Cycle)
      if (dx < 0 && canNext && nextCycle) {
        triggerHaptic()
        window.dispatchEvent(new CustomEvent(CYCLE_PEEK_EVENT, { detail: nextCycle.id }))
        afterPaint(() => {
          onCycleChange?.(nextCycle.id)
          window.history.replaceState(null, '', `${route}?cycleId=${nextCycle.id}`)
        })
      }
      // Swiping right (Prev / Older Cycle)
      else if (dx > 0 && canPrev && prevCycle) {
        triggerHaptic()
        window.dispatchEvent(new CustomEvent(CYCLE_PEEK_EVENT, { detail: prevCycle.id }))
        afterPaint(() => {
          onCycleChange?.(prevCycle.id)
          window.history.replaceState(null, '', `${route}?cycleId=${prevCycle.id}`)
        })
      }
    }

    animate(liveDragX, 0, { type: "spring", stiffness: 500, damping: 40 }).then(() => {
      setIsSwipingState(false)
    })

    touchStartX.current = null
    touchStartY.current = null
    isHorizontal.current = false
    isTracking.current = false
  }

  const contentChildren: React.ReactNode[] = []
  const fixedChildren: React.ReactNode[] = []

  React.Children.forEach(children, (child) => {
    if (
      React.isValidElement(child) &&
      ((child.type as any)?.displayName === "CycleMobileBar" ||
        (typeof child.type === "function" && ((child.type as any).name === "CycleMobileBar" || (child.type as any).displayName === "CycleMobileBar")))
    ) {
      fixedChildren.push(child)
    } else {
      contentChildren.push(child)
    }
  })


  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      className={`relative w-full touch-pan-y overflow-x-clip ${className}`}
    >
      {/* Clean Centered Directional Arrows on Left/Right Margins (Driven purely by GPU transforms) */}
      {prevCycle && (
        <motion.div
          style={{
            opacity: isSwipingState ? prevArrowOpacity : 0,
            scale: prevArrowScale,
            x: prevArrowX,
          }}
          className="fixed top-1/2 -translate-y-1/2 left-3 z-50 pointer-events-none flex items-center justify-center h-11 w-11 bg-background/95 border border-border text-foreground shadow-xl rounded-full"
        >
          <ChevronLeft className="h-6 w-6 text-foreground" />
        </motion.div>
      )}

      {nextCycle && (
        <motion.div
          style={{
            opacity: isSwipingState ? nextArrowOpacity : 0,
            scale: nextArrowScale,
            x: nextArrowX,
          }}
          className="fixed top-1/2 -translate-y-1/2 right-3 z-50 pointer-events-none flex items-center justify-center h-11 w-11 bg-background/95 border border-border text-foreground shadow-xl rounded-full"
        >
          <ChevronRight className="h-6 w-6 text-foreground" />
        </motion.div>
      )}

      {/* Main Active Cycle Content — never remounts on cycle change */}
      <motion.div
        style={{
          x: liveDragX,
          transform: "translateZ(0)",
          willChange: isSwipingState ? "transform" : "auto",
        }}
        className={cn(
          "w-full",
          isSwipingState && "pointer-events-none select-none"
        )}
      >
        <div ref={pageRef}>{contentChildren}</div>
      </motion.div>
      {fixedChildren}
    </div>
  )
}


