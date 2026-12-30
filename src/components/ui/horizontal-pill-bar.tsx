"use client"

import * as React from "react"
import { cn } from "@/lib/utils"

interface HorizontalPillBarProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Width of the edge fade gradient in pixels (default: 32) */
  fadeSize?: number
  /** Automatically scroll clicked pill into center view (default: true) */
  autoCenterOnClick?: boolean
}

/**
 * Single-row horizontal scrollable pill bar modeled after Revolut, Spotify, and YouTube.
 * - Dynamic CSS `mask-image` edge fade that only appears on sides with hidden overflow.
 * - Auto-centers tapped pills smoothly via `scrollIntoView`.
 * - Sets `data-no-swipe="true"` and `touch-action: pan-x` so horizontal drags never trigger parent cycle swipes.
 */
export function HorizontalPillBar({
  children,
  className,
  fadeSize = 32,
  autoCenterOnClick = true,
  style,
  onClick,
  ...props
}: HorizontalPillBarProps) {
  const scrollRef = React.useRef<HTMLDivElement>(null)
  const [edges, setEdges] = React.useState({ left: false, right: false })
  const dragStateRef = React.useRef({
    isDown: false,
    startX: 0,
    startScrollLeft: 0,
    didDrag: false,
  })

  const updateEdges = React.useCallback(() => {
    const el = scrollRef.current
    if (!el) return
    const left = el.scrollLeft > 2
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2
    setEdges((prev) => (prev.left === left && prev.right === right ? prev : { left, right }))
  }, [])

  React.useEffect(() => {
    const el = scrollRef.current
    if (!el) return

    updateEdges()

    const handleScroll = () => updateEdges()
    el.addEventListener("scroll", handleScroll, { passive: true })

    const ro = new ResizeObserver(() => updateEdges())
    ro.observe(el)
    // Also observe children width changes
    Array.from(el.children).forEach((child) => ro.observe(child))

    return () => {
      el.removeEventListener("scroll", handleScroll)
      ro.disconnect()
    }
  }, [updateEdges, children])

  const maskGradient = React.useMemo(() => {
    if (!edges.left && !edges.right) return undefined
    if (!edges.left && edges.right) {
      return `linear-gradient(to right, #000 0%, #000 calc(100% - ${fadeSize}px), transparent 100%)`
    }
    if (edges.left && !edges.right) {
      return `linear-gradient(to right, transparent 0%, #000 ${fadeSize}px, #000 100%)`
    }
    const dualFade = Math.max(20, fadeSize - 4)
    return `linear-gradient(to right, transparent 0%, #000 ${dualFade}px, #000 calc(100% - ${dualFade}px), transparent 100%)`
  }, [edges.left, edges.right, fadeSize])

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = scrollRef.current
    if (!el) return
    dragStateRef.current = {
      isDown: true,
      startX: e.pageX,
      startScrollLeft: el.scrollLeft,
      didDrag: false,
    }
  }

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = scrollRef.current
    const state = dragStateRef.current
    if (!el || !state.isDown) return
    const delta = e.pageX - state.startX
    if (Math.abs(delta) > 5) {
      state.didDrag = true
      el.scrollLeft = state.startScrollLeft - delta
    }
  }

  const handleMouseUpOrLeave = () => {
    dragStateRef.current.isDown = false
  }

  const handleClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (dragStateRef.current.didDrag) {
      e.preventDefault()
      e.stopPropagation()
      dragStateRef.current.didDrag = false
    }
  }

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (autoCenterOnClick) {
      const target = (e.target as HTMLElement | null)?.closest("button, a, [role='tab']")
      if (target && scrollRef.current?.contains(target)) {
        target.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" })
      }
    }
    onClick?.(e)
  }

  return (
    <div
      ref={scrollRef}
      data-no-swipe="true"
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUpOrLeave}
      onMouseLeave={handleMouseUpOrLeave}
      onClickCapture={handleClickCapture}
      onClick={handleClick}
      className={cn(
        "flex flex-nowrap items-center gap-1.5 overflow-x-auto scrollbar-hide pb-2 border-b border-border/30 scroll-smooth cursor-grab active:cursor-grabbing",
        className
      )}
      style={{
        touchAction: "pan-x",
        WebkitOverflowScrolling: "touch",
        maskImage: maskGradient,
        WebkitMaskImage: maskGradient,
        ...style,
      }}
      {...props}
    >
      {children}
    </div>
  )
}
