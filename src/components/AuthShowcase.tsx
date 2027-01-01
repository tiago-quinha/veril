"use client"

import React, { useState } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { cn } from "@/lib/utils"
import { Tilt } from "@/components/unlumen-ui/tilt"
import { ClippedCircle } from "@/components/unlumen-ui/clipped-circle"
import { t as tr } from "@/lib/i18n"

interface FeatureSlide {
  id: string
  tabLabel: string
  badge: string
  title: string
  description: string
  screenshot: string
  caption: string
}

const SLIDES: FeatureSlide[] = [
  {
    id: "cycles",
    tabLabel: "Payday Cycles",
    badge: "Real-World Timing",
    title: "BUILT AROUND YOUR PAYDAY, NOT DAY 1 TO 31.",
    description:
      "Track liquidity from salary deposit to salary deposit. Veril models your real burn velocity with recency decay so you always know your exact Safe-to-Spend today.",
    screenshot: "/showcase/dashboard.png",
    caption: "Live Payday-Cycle Liquidity Forecast",
  },
  {
    id: "ledger",
    tabLabel: "Live Capture",
    badge: "Zero Bank Passwords",
    title: "INSTANT EXPENSE CAPTURE WITH ZERO BANK LOGINS.",
    description:
      "Native Android notification parsing, Apple Pay Shortcuts, voice dictation, and PDF/CSV statement import — processed privately without ever sharing banking passwords.",
    screenshot: "/showcase/ledger.png",
    caption: "Real-Time Categorized Ledger",
  },
  {
    id: "pockets",
    tabLabel: "Pockets",
    badge: "Pay Yourself First",
    title: "SEPARATE SAVINGS GOALS ON DAY 1 OF YOUR CYCLE.",
    description:
      "Lock emergency reserves and custom goals away from your daily spending balance so you stop trying to save whatever happens to be left on Day 30.",
    screenshot: "/showcase/pockets.png",
    caption: "Dedicated Savings Pockets & Targets",
  },
  {
    id: "portfolio",
    tabLabel: "Portfolio",
    badge: "Multi-Asset Wealth",
    title: "STOCKS, ETFS, AND CRYPTO IN ONE UNIFIED VIEW.",
    description:
      "Monitor your entire investment portfolio alongside your daily cash flow with live market quotes, real cost basis, and zero synthetic price smoothing.",
    screenshot: "/showcase/portfolio.png",
    caption: "Live Multi-Asset Portfolio Valuation",
  },
]

export function AuthShowcase() {
  const [activeTab, setActiveTab] = useState<string>("cycles")
  const [isPaused, setIsPaused] = useState(false)
  const currentSlide = SLIDES.find((s) => s.id === activeTab) || SLIDES[0]

  React.useEffect(() => {
    if (isPaused) return
    const interval = setInterval(() => {
      setActiveTab((prev) => {
        const currentIndex = SLIDES.findIndex((s) => s.id === prev)
        const nextIndex = (currentIndex + 1) % SLIDES.length
        return SLIDES[nextIndex].id
      })
    }, 5500)

    return () => clearInterval(interval)
  }, [isPaused, activeTab])

  return (
    <div
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      className="w-full max-w-xl xl:max-w-2xl flex flex-col justify-center space-y-4 sm:space-y-5 text-foreground my-auto select-none font-mono"
    >
      {/* Header */}
      <div className="space-y-2 border-b border-border/80 pb-4 relative">
        <h2 className="text-3xl sm:text-4xl xl:text-5xl font-black tracking-tighter text-foreground leading-[0.95] uppercase font-sans">{tr("MASTER YOUR MONEY ")}<br className="hidden sm:inline" />
          <span className="text-muted-foreground font-light">{tr("WITHOUT SPREADSHEET ANXIETY.")}</span>
        </h2>
        <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed max-w-xl font-mono">{tr("Payday-cycle personal finance engineered for clarity. Real-time capture, mathematical burn forecasting, and zero bank passwords.")}</p>
      </div>

      {/* 4-Column Tab Switcher */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-0 border border-border/80 bg-background divide-y sm:divide-y-0 sm:divide-x divide-border/80 relative rounded-xl overflow-hidden">
        {SLIDES.map((slide) => {
          const isActive = slide.id === activeTab
          return (
            <button
              key={slide.id}
              type="button"
              onClick={() => setActiveTab(slide.id)}
              className={cn(
                "px-3 py-2.5 text-[11px] sm:text-xs font-bold tracking-wider uppercase transition-colors text-center cursor-pointer relative overflow-hidden",
                isActive
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:text-foreground hover:bg-secondary/40"
              )}
            >
              <span>{tr(slide.tabLabel)}</span>
              {isActive && !isPaused && (
                <motion.div
                  key={slide.id}
                  initial={{ width: "0%" }}
                  animate={{ width: "100%" }}
                  transition={{ duration: 5.5, ease: "linear" }}
                  className="absolute bottom-0 left-0 h-[2.5px] bg-emerald-500"
                />
              )}
            </button>
          )
        })}
      </div>

      {/* Real App Preview Showcase Card */}
      <Tilt
        rotationFactor={3}
        className="border border-border/80 bg-card/60 hover:border-emerald-500/30 hover:bg-secondary/25 transition-all duration-300 p-5 sm:p-6 relative h-[430px] sm:h-[460px] flex rounded-2xl shadow-none group overflow-hidden"
      >
        <AnimatePresence mode="wait">
          <motion.div
            key={currentSlide.id}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16 }}
            className="grid grid-cols-12 gap-5 items-center w-full h-full z-10"
          >
            {/* Left Copy Column */}
            <div className="col-span-6 flex flex-col justify-center space-y-4">
              <div className="space-y-2 border-l-2 border-emerald-500 pl-3.5">
                <span className="text-[10px] text-emerald-500 font-bold uppercase tracking-[0.18em] block font-mono">
                  {tr(currentSlide.badge)}
                </span>
                <h3 className="text-lg xl:text-xl font-black tracking-tight text-foreground uppercase font-sans leading-tight">
                  {tr(currentSlide.title)}
                </h3>
              </div>

              <p className="text-xs text-muted-foreground leading-relaxed font-mono">
                {tr(currentSlide.description)}
              </p>

              <div className="pt-2 border-t border-border/50 flex items-center gap-2 text-[10px] uppercase tracking-wider text-muted-foreground font-mono">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 shrink-0" />
                <span>{tr(currentSlide.caption)}</span>
              </div>
            </div>

            {/* Right Real Veril Device Preview */}
            <div className="col-span-6 flex items-center justify-center h-full overflow-hidden">
              <div className="relative w-[210px] xl:w-[228px] h-[400px] xl:h-[420px] rounded-[28px] p-[6px] bg-gradient-to-b from-zinc-700/80 via-zinc-900 to-zinc-950 border border-white/15 shadow-2xl">
                <div className="relative w-full h-full rounded-[22px] overflow-hidden bg-[#09090b]">
                  <img
                    src={currentSlide.screenshot}
                    alt={tr(currentSlide.caption)}
                    className="w-full h-full object-cover object-top"
                  />
                </div>
              </div>
            </div>
          </motion.div>
        </AnimatePresence>

        <ClippedCircle circleClassName="bg-foreground/5" circleSize={500} />
      </Tilt>
    </div>
  )
}
