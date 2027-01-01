"use client"

import React, { useState, useRef, useEffect } from "react"
import { useSystem } from "@/lib/SystemContext"
import { cn } from "@/lib/utils"
import { motion, AnimatePresence } from "framer-motion"
import { BLENDER_EASE } from "@/components/ui/collapsible-section"
import { t as tr } from "@/lib/i18n"

interface PrivacyValueProps {
  children: React.ReactNode
  className?: string
}

/**
 * Tactile Privacy / Safe-Deposit Balance Reveal.
 * - Desktop: hover to peel back the privacy veil smoothly.
 * - Mobile: tap to peek for 2.6s (with subtle haptic feedback), tap again to conceal.
 * - Pure GPU-composited clip-path + opacity/blur transition (zero layout shift).
 */
export function PrivacyValue({ children, className }: PrivacyValueProps) {
  const { isPrivacyMode } = useSystem()
  const [isHovered, setIsHovered] = useState(false)
  const [isPeeking, setIsPeeking] = useState(false)
  const peekTimerRef = useRef<number | null>(null)

  useEffect(() => {
    if (!isPrivacyMode) {
      setIsPeeking(false)
      if (peekTimerRef.current) {
        window.clearTimeout(peekTimerRef.current)
        peekTimerRef.current = null
      }
    }
    return () => {
      if (peekTimerRef.current) {
        window.clearTimeout(peekTimerRef.current)
      }
    }
  }, [isPrivacyMode])

  const showValue = !isPrivacyMode || isHovered || isPeeking

  const handleTapPeek = (e: React.MouseEvent) => {
    if (!isPrivacyMode) return
    e.stopPropagation()
    if (peekTimerRef.current) {
      window.clearTimeout(peekTimerRef.current)
      peekTimerRef.current = null
    }
    if (isPeeking) {
      setIsPeeking(false)
      return
    }
    try {
      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        navigator.vibrate(8)
      }
    } catch {}
    setIsPeeking(true)
    peekTimerRef.current = window.setTimeout(() => {
      setIsPeeking(false)
      peekTimerRef.current = null
    }, 2600)
  }

  return (
    <span
      className={cn(
        "relative inline-flex items-center select-none rounded-[5px]",
        isPrivacyMode && "cursor-pointer",
        className
      )}
      onMouseEnter={() => isPrivacyMode && setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onClick={handleTapPeek}
      title={isPrivacyMode ? (showValue ? tr("Tap to conceal") : tr("Tap to peek")) : undefined}
    >
      <span
        className={cn(
          "block transition-[filter,opacity,transform] duration-300 ease-out will-change-[filter,opacity,transform]",
          !showValue
            ? "blur-[6px] opacity-20 scale-[0.97] pointer-events-none"
            : "blur-0 opacity-100 scale-100"
        )}
      >
        {children}
      </span>

      <AnimatePresence initial={false}>
        {!showValue && (
          <motion.span
            key="privacy-curtain"
            initial={{ opacity: 0, clipPath: "inset(0 100% 0 0)" }}
            animate={{ opacity: 1, clipPath: "inset(0 0% 0 0)" }}
            exit={{ opacity: 0, clipPath: "inset(0 0% 0 100%)" }}
            transition={{ duration: 0.34, ease: BLENDER_EASE }}
            className="absolute inset-0 flex items-center justify-center pointer-events-none z-10 rounded-[5px] bg-secondary/75 dark:bg-zinc-900/80 backdrop-blur-[3px] border border-border/60"
          >
            <span className="font-mono text-[10px] font-bold tracking-[0.22em] text-muted-foreground/90 px-1.5 leading-none">
              ••••
            </span>
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  )
}
