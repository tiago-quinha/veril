"use client"

import * as React from "react"
import { motion, AnimatePresence } from "framer-motion"
import { Delete } from "lucide-react"
import { cn } from "@/lib/utils"
import { getLocale, t as tr } from "@/lib/i18n"
import { showDecimal } from "@/lib/decimal-input"

interface TactileAmountKeypadProps {
  value: string
  onChange: (next: string) => void
  currencySymbol: string
  isIncome?: boolean
  className?: string
}

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "backspace"] as const

/**
 * Motion-first tactile numeric keypad with rolling odometer digits.
 * Inspired by native fintech keypads (Apple Cash / Revolut / motionin.design).
 */
export function TactileAmountKeypad({
  value,
  onChange,
  currencySymbol,
  isIncome = false,
  className,
}: TactileAmountKeypadProps) {
  const handleKeyPress = React.useCallback(
    (key: (typeof KEYS)[number]) => {
      if (key === "backspace") {
        onChange(value.slice(0, -1))
        return
      }
      if (key === ".") {
        if (value.includes(".")) return
        onChange(value === "" ? "0." : `${value}.`)
        return
      }
      // Limit to 2 decimal places & max 7 integer digits
      const parts = value.split(".")
      if (parts.length === 2 && parts[1].length >= 2) return
      if (parts.length === 1 && parts[0].length >= 7) return
      if (value === "0" && key === "0") return
      if (value === "0" && key !== "0") {
        onChange(key)
        return
      }
      onChange(`${value}${key}`)
    },
    [value, onChange]
  )

  const displayStr = showDecimal(value === "" ? "0.00" : value, getLocale())
  const chars = displayStr.split("")

  return (
    <div className={cn("space-y-3 select-none", className)}>
      {/* Animated Rolling Odometer Amount Display — optically & geometrically centered */}
      <motion.div
        animate={{
          scale: [0.988, 1],
        }}
        key={isIncome ? "box-in" : "box-out"}
        transition={{ type: "spring", stiffness: 460, damping: 28, mass: 0.6 }}
        className={cn(
          "h-[74px] px-4 rounded-xl border flex items-center justify-center transition-colors duration-300",
          isIncome
            ? "bg-emerald-500/[0.06] border-emerald-500/35 shadow-[0_0_24px_rgba(16,185,129,0.08)]"
            : "bg-foreground/[0.025] dark:bg-white/[0.025] border-border/60 dark:border-white/[0.08]"
        )}
      >
        <div
          className={cn(
            "grid grid-cols-[1fr_auto_1fr] items-center w-full transition-colors duration-300",
            value === ""
              ? isIncome
                ? "text-emerald-500/50"
                : "text-muted-foreground/40"
              : isIncome
                ? "text-emerald-500"
                : "text-foreground"
          )}
        >
          {/* Left column: crisp antialiased sign + currency symbol (never clipped) */}
          <div className="justify-self-end pr-1.5 inline-flex items-center gap-0.5 font-sans text-2xl font-semibold leading-normal antialiased opacity-80">
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span
                key={isIncome ? "sign-plus" : "sign-minus"}
                initial={{ opacity: 0, y: isIncome ? 8 : -8, scale: 0.85 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: isIncome ? -8 : 8, scale: 0.85 }}
                transition={{ type: "spring", stiffness: 520, damping: 30, mass: 0.5 }}
                className="inline-block font-mono"
              >
                {isIncome ? "+" : "-"}
              </motion.span>
            </AnimatePresence>
            <span className="inline-block">{currencySymbol}</span>
          </div>

          {/* Center column: dead-center rolling digits */}
          <div className="flex items-center justify-center font-bold tracking-tighter num-tabular text-4xl leading-none py-1">
            <AnimatePresence mode="popLayout" initial={false}>
              {chars.map((ch, idx) => (
                <motion.span
                  key={`${idx}-${ch}`}
                  initial={{ opacity: 0, y: 12, scale: 0.85 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -10, scale: 0.85 }}
                  transition={{ type: "spring", stiffness: 520, damping: 32, mass: 0.5 }}
                  className="inline-block transition-colors duration-300"
                >
                  {ch}
                </motion.span>
              ))}
            </AnimatePresence>
          </div>

          {/* Right column: symmetric counterweight for exact optical centering */}
          <div aria-hidden="true" />
        </div>
      </motion.div>

      {/* 3x4 Machined Tactile Keypad */}
      <div className="grid grid-cols-3 gap-1.5">
        {KEYS.map((key) => {
          const isBackspace = key === "backspace"
          return (
            <button
              key={key}
              type="button"
              onClick={() => handleKeyPress(key)}
              aria-label={isBackspace ? tr("Backspace") : key === "." ? tr("Decimal point") : tr("Digit {key}", { key: key })}
              className={cn(
                "h-11 rounded-xl border border-border/50 dark:border-white/[0.08] bg-foreground/[0.03] dark:bg-white/[0.035] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] hover:bg-foreground/[0.07] dark:hover:bg-white/[0.08] active:scale-[0.94] transition-all flex items-center justify-center font-mono text-base font-semibold text-foreground cursor-pointer",
                isBackspace && "text-muted-foreground hover:text-foreground"
              )}
            >
              {isBackspace ? <Delete className="h-4 w-4" /> : key === "." ? showDecimal(".", getLocale()) : key}
            </button>
          )
        })}
      </div>
    </div>
  )
}
