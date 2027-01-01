"use client"

import React, { useState, useEffect } from "react"
import Link from "next/link"
import dynamic from "next/dynamic"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import {
  Home,
  List,
  PieChart,
  Briefcase,
  Shield,
  ShieldOff,
  LogOut,
  User,
  Sun,
  Moon,
  Sliders,
  Tag,
  Brain,
  Radio,
  PanelLeftClose,
  PanelLeftOpen,
  LayoutGrid,
  X,
  PiggyBank, CreditCard,
} from "lucide-react"
import { useTheme } from "next-themes"
import { cn } from "@/lib/utils"
import { useSystem } from "@/lib/SystemContext"
import { motion, AnimatePresence } from "framer-motion"
import { VerilLogo } from "@/components/VerilLogo"
import { triggerHapticImpact } from "@/lib/haptics"
import { ImpactStyle } from "@capacitor/haptics"
import { t as tr } from "@/lib/i18n"

const SystemSettingsModal = dynamic(
  () => import("@/components/SystemSettingsModal").then((m) => ({ default: m.SystemSettingsModal })),
  { ssr: false }
)

const navigation = [
  { name: "Dashboard", href: "/", icon: Home, desc: "Global Overview" },
  { name: "Ledger", href: "/expenses", icon: List, desc: "Transaction history" },
  { name: "Radar", href: "/radar", icon: Radio, desc: "Subscription Radar" },
  { name: "Portfolio", href: "/portfolio", icon: Briefcase, desc: "Investments & Net Worth" },
  { name: "Categories", href: "/categories", icon: Tag, desc: "Category analysis" },
  { name: "Budgets", href: "/budgets", icon: PieChart, desc: "Budget planning" },
  { name: "Cards", href: "/cards", icon: CreditCard, desc: "Separate accounts" },
  { name: "Pockets", href: "/pockets", icon: PiggyBank, desc: "Savings goals" },
  { name: "Memory", href: "/memory", icon: Brain, desc: "AI Context Memory" },
]

// 4 primary thumb destinations + 5th "More" utility sheet
const mobilePrimaryNav = [
  { name: "Home", href: "/", icon: Home },
  { name: "Ledger", href: "/expenses", icon: List },
  { name: "Portfolio", href: "/portfolio", icon: Briefcase },
  { name: "Radar", href: "/radar", icon: Radio },
]

const mobileSecondaryNav = [
  { name: "Cards", href: "/cards", icon: CreditCard, desc: "Separate accounts" },
  { name: "Categories", href: "/categories", icon: Tag, desc: "Spending structure" },
  { name: "Budgets", href: "/budgets", icon: PieChart, desc: "Cycle limits" },
  { name: "Pockets", href: "/pockets", icon: PiggyBank, desc: "Savings goals" },
  { name: "Memory", href: "/memory", icon: Brain, desc: "AI overrides" },
]

export function Navigation() {
  const pathname = usePathname()
  const router = useRouter()
  const searchParams = useSearchParams()
  const cycleId = searchParams ? searchParams.get("cycleId") : null
  const {
    isPrivacyMode,
    setPrivacyMode,
    profile,
    signOut,
    isPro,
    isSettingsOpen,
    setSettingsOpen,
    setSettingsActiveTab,
    setSubscriptionOnly,
    isSidebarCollapsed,
    toggleSidebar,
  } = useSystem()
  const [mounted, setMounted] = useState(false)
  const [isMoreOpen, setIsMoreOpen] = useState(false)
  const { theme, setTheme } = useTheme()
  const [pendingHref, setPendingHref] = useState<string | null>(null)

  const activeHref = pendingHref?.split("?")[0] ?? pathname
  const isSecondaryActive =
    activeHref === "/categories" || activeHref === "/budgets" || activeHref === "/pockets" || activeHref === "/memory" || activeHref === "/cards"

  useEffect(() => {
    setMounted(true)
  }, [])

  useEffect(() => {
    setPendingHref(null)
    setIsMoreOpen(false)
  }, [pathname])

  const getTargetHref = (href: string) => {
    const isCycleRoute =
      href === "/" || href === "/expenses" || href === "/categories" || href === "/budgets"
    return isCycleRoute && cycleId ? `${href}?cycleId=${cycleId}` : href
  }

  const isPublicPage = pathname === "/login" || pathname === "/signup"
  if (isPublicPage) return null

  return (
    <>
      {/* Desktop / Tablet Machined Rail Sidebar */}
      <aside
        className={cn(
          "hidden md:flex md:flex-col md:fixed md:inset-y-0 left-0 bg-background border-r border-border/80 z-40 transition-all duration-300",
          isSidebarCollapsed ? "md:w-16" : "md:w-64"
        )}
      >
        <div className="flex flex-col h-full pt-5 pb-4">
          {/* Brand & Collapse Toggle */}
          <div className={cn("mb-5 space-y-3", isSidebarCollapsed ? "px-2.5" : "px-5")}>
            <div
              className={cn(
                "flex items-center",
                isSidebarCollapsed ? "flex-col gap-2 justify-center" : "justify-between"
              )}
            >
              <Link href="/" prefetch={false} className="flex items-center gap-3 group min-w-0">
                <VerilLogo size={30} variant="blade" className="transition-transform group-hover:scale-105" />
                {!isSidebarCollapsed && (
                  <div className="min-w-0">
                    <h1 className="text-base font-black tracking-[-0.04em] uppercase leading-none text-foreground truncate flex items-baseline">
                      <span>{tr("VERIL")}</span>
                      <span className="inline-block w-1.5 h-1.5 rounded-[2px] bg-emerald-500 ml-1 mb-[0.06em]" />
                    </h1>
                    <p className="text-[8.5px] font-mono text-muted-foreground tracking-widest uppercase mt-0.5 truncate">{tr("Personal Finance")}</p>
                  </div>
                )}
              </Link>

              <button
                type="button"
                onClick={toggleSidebar}
                className="h-7 w-7 rounded-[6px] flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-secondary/60 transition-colors border border-border/60 cursor-pointer shrink-0"
                title={isSidebarCollapsed ? tr("Expand Sidebar") : tr("Collapse Sidebar")}
              >
                {isSidebarCollapsed ? (
                  <PanelLeftOpen className="h-3.5 w-3.5" />
                ) : (
                  <PanelLeftClose className="h-3.5 w-3.5" />
                )}
              </button>
            </div>

            {/* User Identity Plaque */}
            {profile &&
              (!isSidebarCollapsed ? (
                <div className="p-2.5 rounded-[10px] surface-instrument space-y-1.5">
                  <div className="flex items-center justify-between text-[9px] font-mono text-muted-foreground">
                    <span className="flex items-center gap-1.5 uppercase">
                      <User className="h-2.5 w-2.5" />{tr(" Account")}</span>
                    <button
                      onClick={signOut}
                      className="hover:text-destructive transition-colors text-[9px] uppercase font-bold flex items-center gap-1 cursor-pointer"
                      title={tr("Sign Out")}
                    >
                      <span>{tr("Sign Out")}</span> <LogOut className="h-2.5 w-2.5" />
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-semibold truncate text-foreground">
                      {profile.username || tr("User")}
                    </p>
                    {isPro ? (
                      <span className="px-2 py-0.5 rounded-[5px] text-[8px] uppercase font-mono font-bold text-emerald-500 bg-emerald-500/10 border border-emerald-500/30">{tr("PRO")}</span>
                    ) : (
                      <button
                        onClick={() => {
                          setSettingsActiveTab("pro")
                          setSubscriptionOnly(true)
                          setSettingsOpen(true)
                        }}
                        className="px-2 py-0.5 rounded-[5px] bg-foreground text-background text-[8px] uppercase font-mono font-bold tracking-tight hover:bg-emerald-500 hover:text-white transition-colors shrink-0 cursor-pointer"
                      >{tr("Upgrade")}</button>
                    )}
                  </div>
                </div>
              ) : (
                <div
                  className="flex flex-col items-center justify-center py-1.5 rounded-[8px] surface-instrument"
                  title={`${profile.username || "User"} (${isPro ? "PRO" : "Core"})`}
                >
                  <User className="h-3.5 w-3.5 text-muted-foreground" />
                  {isPro && <span className="text-[7px] font-mono font-bold text-emerald-500 mt-0.5">{tr("PRO")}</span>}
                </div>
              ))}
          </div>

          {/* Core Navigation Links — Prefetched Next.js Links */}
          <nav className={cn("flex-1 space-y-1 overflow-y-auto", isSidebarCollapsed ? "px-2" : "px-3")}>
            {navigation.map((item) => {
              const targetHref = getTargetHref(item.href)
              const isActive = activeHref === item.href
              return (
                <Link
                  key={item.name}
                  href={targetHref}
                  prefetch={false}
                  onClick={() => setPendingHref(targetHref)}
                  onMouseEnter={() => router.prefetch(targetHref)}
                  data-tour={item.name === "Ledger" ? "nav-ledger" : undefined}
                  title={isSidebarCollapsed ? item.name : undefined}
                  aria-label={tr(item.name)}
                  className={cn(
                    "group relative isolate flex items-center w-full rounded-[8px] transition-colors duration-150 select-none",
                    isSidebarCollapsed ? "justify-center py-2.5 px-0" : "justify-between px-3 py-2.5",
                    isActive
                      ? "text-foreground"
                      : "text-muted-foreground hover:bg-foreground/[0.03] hover:text-foreground"
                  )}
                >
                  {isActive && (
                    <motion.div
                      layoutId="activeNavDesktop"
                      transition={{ type: "spring", stiffness: 500, damping: 36 }}
                      className="absolute inset-0 -z-10 rounded-[8px] surface-elevated"
                    />
                  )}
                  <div className={cn("flex items-center", isSidebarCollapsed ? "justify-center w-full" : "gap-3")}>
                    <item.icon
                      data-tour={item.name === "Ledger" ? "nav-ledger-icon" : undefined}
                      className={cn(
                        "h-4 w-4 transition-colors shrink-0",
                        isSidebarCollapsed && "mx-auto",
                        isActive ? "text-foreground" : "text-muted-foreground group-hover:text-foreground"
                      )}
                    />
                    {!isSidebarCollapsed && (
                      <span className="text-[12px] font-medium tracking-tight truncate">
                        {tr(item.name)}
                      </span>
                    )}
                  </div>
                  {!isSidebarCollapsed && isActive && (
                    <span className="h-1.5 w-1.5 rounded-full bg-foreground/80 shrink-0" />
                  )}
                </Link>
              )
            })}
          </nav>

          {/* Hardware Quick Controls Footer */}
          <div className={cn("border-t border-border/70 mt-auto pt-3", isSidebarCollapsed ? "px-2" : "px-4")}>
            {!isSidebarCollapsed ? (
              <div className="grid grid-cols-3 gap-1 p-1 rounded-[9px] surface-well">
                <button
                  type="button"
                  onClick={() => setPrivacyMode(!isPrivacyMode)}
                  aria-label={tr("Toggle Safe-Deposit Privacy Mode")}
                  className={cn(
                    "flex items-center justify-center py-1.5 px-1 rounded-[6px] transition-colors text-[9px] font-mono uppercase font-semibold gap-1 select-none cursor-pointer",
                    isPrivacyMode
                      ? "bg-foreground text-background"
                      : "text-muted-foreground hover:text-foreground hover:bg-foreground/[0.04]"
                  )}
                  title={tr("Toggle Privacy Mode")}
                >
                  {isPrivacyMode ? (
                    <Shield className="h-3 w-3 shrink-0" />
                  ) : (
                    <ShieldOff className="h-3 w-3 shrink-0 opacity-65" />
                  )}
                  <span>{isPrivacyMode ? tr("Hidden") : tr("Privacy")}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
                  aria-label={tr("Switch Theme")}
                  className="flex items-center justify-center py-1.5 px-1 rounded-[6px] text-muted-foreground hover:text-foreground hover:bg-foreground/[0.04] transition-colors text-[9px] font-mono uppercase font-semibold gap-1 select-none cursor-pointer"
                  title={tr("Switch Theme")}
                >
                  {!mounted ? (
                    <div className="h-3 w-3 animate-pulse bg-muted rounded-full" />
                  ) : theme === "dark" ? (
                    <Moon className="h-3 w-3 shrink-0" />
                  ) : (
                    <Sun className="h-3 w-3 shrink-0" />
                  )}
                  <span>{!mounted ? tr("Theme") : theme === "dark" ? tr("Dark") : tr("Light")}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSettingsOpen(true)}
                  aria-label={tr("System Settings")}
                  className="flex items-center justify-center py-1.5 px-1 rounded-[6px] text-muted-foreground hover:text-foreground hover:bg-foreground/[0.04] transition-colors text-[9px] font-mono uppercase font-semibold gap-1 select-none cursor-pointer"
                  title={tr("Settings")}
                >
                  <Sliders className="h-3 w-3 shrink-0" />
                  <span>{tr("Config")}</span>
                </button>
              </div>
            ) : (
              <div className="flex flex-col gap-1.5 items-center">
                <button
                  type="button"
                  onClick={() => setPrivacyMode(!isPrivacyMode)}
                  aria-label={tr("Toggle Safe-Deposit Privacy Mode")}
                  className={cn(
                    "h-8 w-8 rounded-[7px] flex items-center justify-center border transition-colors cursor-pointer select-none",
                    isPrivacyMode
                      ? "bg-foreground text-background border-foreground"
                      : "border-border/60 bg-card/60 text-muted-foreground hover:text-foreground"
                  )}
                  title={isPrivacyMode ? tr("Privacy Active") : tr("Enable Privacy Mode")}
                >
                  {isPrivacyMode ? <Shield className="h-3.5 w-3.5" /> : <ShieldOff className="h-3.5 w-3.5 opacity-60" />}
                </button>

                <button
                  type="button"
                  onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
                  aria-label={tr("Switch Theme")}
                  className="h-8 w-8 rounded-[7px] flex items-center justify-center border border-border/60 bg-card/60 text-muted-foreground hover:text-foreground transition-colors cursor-pointer select-none"
                  title={tr("Toggle Theme")}
                >
                  {theme === "dark" ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
                </button>

                <button
                  type="button"
                  onClick={() => setSettingsOpen(true)}
                  aria-label={tr("System Settings")}
                  className="h-8 w-8 rounded-[7px] flex items-center justify-center border border-border/60 bg-card/60 text-muted-foreground hover:text-foreground transition-colors cursor-pointer select-none"
                  title={tr("Settings")}
                >
                  <Sliders className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* Mobile 5-Slot Unified Floating Frosted Console (Docked Cycle Strip + Nav Bar) */}
      {mounted && (
        <nav
          data-no-swipe="true"
          className="md:hidden fixed bottom-0 left-0 right-0 z-[99999] px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1 pointer-events-none"
        >
          <div className="pointer-events-auto mx-auto max-w-md rounded-2xl bg-background/96 dark:bg-[#101015]/96 border border-foreground/[0.09] shadow-[0_12px_32px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.07)] overflow-hidden">
            {/* Persistent Blender-eased hydraulic cycle slot — smoothly collapses/expands right into the 1px seam across route switches AND Cycle <-> All-Time */}
            {(() => {
              const routeHasCycle =
                activeHref === "/" ||
                activeHref === "/portfolio" ||
                activeHref === "/budgets" ||
                activeHref === "/categories"
              return (
                <div
                  style={{ contain: "layout style" }}
                  className={cn(
                    "grid w-full transition-[grid-template-rows,opacity] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]",
                    routeHasCycle
                      ? "grid-rows-[1fr] opacity-100 [&:has([data-cycle-visible='false'])]:grid-rows-[0fr] [&:has([data-cycle-visible='false'])]:opacity-0"
                      : "grid-rows-[0fr] opacity-0 pointer-events-none"
                  )}
                >
                  <div className="overflow-hidden min-h-0">
                    <div
                      id="veril-mobile-cycle-slot"
                      className="h-9 w-full border-b border-foreground/[0.07] bg-foreground/[0.02]"
                    />
                  </div>
                </div>
              )
            })()}

            <div className="px-1.5 py-1">
              {(() => {
                const primaryIdx = mobilePrimaryNav.findIndex((item) => activeHref === item.href)
                const activeSlotIdx = (isMoreOpen || isSecondaryActive) ? 4 : primaryIdx
                return (
                  <div className="relative isolate grid grid-cols-5 h-12 items-center">
                    {/* Pure GPU CSS sliding pill (positive z-0 inside isolate so it never disappears behind dock bg) */}
                    {activeSlotIdx >= 0 && (
                      <span
                        aria-hidden="true"
                        style={{
                          transform: `translate3d(${activeSlotIdx * 100}%, 0, 0)`,
                        }}
                        className="pointer-events-none absolute left-0 top-0.5 bottom-0.5 w-1/5 z-0 rounded-xl bg-foreground/[0.08] border border-foreground/[0.07] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform"
                      />
                    )}
                    {mobilePrimaryNav.map((item) => {
                      const targetHref = getTargetHref(item.href)
                      const isActive = !(isMoreOpen || isSecondaryActive) && activeHref === item.href
                      return (
                        <Link
                          key={item.name}
                          href={targetHref}
                          prefetch={false}
                          onTouchStart={() => router.prefetch(targetHref)}
                          onClick={() => {
                            triggerHapticImpact(ImpactStyle.Light)
                            setIsMoreOpen(false)
                            setPendingHref(targetHref)
                          }}
                          data-tour={item.name === "Ledger" ? "nav-ledger-mobile" : undefined}
                          aria-label={tr(item.name)}
                          className={cn(
                            "relative z-10 flex flex-col items-center justify-center gap-0.5 h-11 rounded-xl transition-colors select-none active:scale-95",
                            isActive ? "text-foreground" : "text-muted-foreground hover:text-foreground"
                          )}
                        >
                          <item.icon className="h-[18px] w-[18px] shrink-0" strokeWidth={isActive ? 2.2 : 1.75} />
                          <span className="text-[10px] font-medium leading-none tracking-tight">{tr(item.name)}</span>
                        </Link>
                      )
                    })}

                    {/* 5th Slot: More Utility Sheet */}
                    <button
                      type="button"
                      onClick={() => {
                        triggerHapticImpact(ImpactStyle.Light)
                        setIsMoreOpen((prev) => !prev)
                      }}
                      aria-label={tr("More navigation and tools")}
                      className={cn(
                        "relative z-10 flex flex-col items-center justify-center gap-0.5 h-11 rounded-xl transition-colors select-none cursor-pointer active:scale-95",
                        isMoreOpen || isSecondaryActive ? "text-foreground" : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      <LayoutGrid className="h-[18px] w-[18px] shrink-0" strokeWidth={isMoreOpen || isSecondaryActive ? 2.2 : 1.75} />
                      <span className="text-[10px] font-medium leading-none tracking-tight">{tr("More")}</span>
                    </button>
                  </div>
                )
              })()}
            </div>
          </div>
        </nav>
      )}

      {/* Mobile "More" Native Draggable Bottom Sheet */}
      <AnimatePresence>
        {isMoreOpen && (
          <div className="md:hidden fixed inset-0 z-[100005] flex items-end justify-center">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsMoreOpen(false)}
              className="fixed inset-0 bg-background/70 backdrop-blur-sm"
            />
            <motion.div
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", damping: 30, stiffness: 360 }}
              drag="y"
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={{ top: 0.05, bottom: 0.6 }}
              onDragEnd={(_, info) => {
                if (info.offset.y > 70 || info.velocity.y > 350) setIsMoreOpen(false)
              }}
              className="relative z-10 w-full bg-popover dark:bg-[#101015] border-t border-border dark:border-white/[0.14] rounded-t-2xl px-4 pb-[max(1.75rem,env(safe-area-inset-bottom))] pt-2 shadow-[0_-16px_48px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.08)] space-y-4"
            >
              <div className="w-12 h-1 bg-muted-foreground/30 rounded-full mx-auto my-1.5 cursor-grab active:cursor-grabbing" />

              <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-foreground truncate">{tr("Workspace & Controls")}</p>
                    {profile?.username && (
                      <p className="text-[10px] font-mono text-muted-foreground truncate">{profile.username}</p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsMoreOpen(false)}
                  aria-label={tr("Close workspace controls")}
                  className="h-10 w-10 rounded-full bg-foreground/[0.05] dark:bg-white/[0.05] flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-white/[0.1] cursor-pointer shrink-0"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Secondary Views Grid */}
              <div className="grid grid-cols-2 gap-2">
                {mobileSecondaryNav.map((item) => {
                  const targetHref = getTargetHref(item.href)
                  const isActive = activeHref === item.href
                  return (
                    <Link
                      key={item.name}
                      href={targetHref}
                      prefetch={false}
                      onClick={() => {
                        triggerHapticImpact(ImpactStyle.Light)
                        setPendingHref(targetHref)
                        setIsMoreOpen(false)
                      }}
                      className={cn(
                        "flex flex-col items-start gap-2 p-3 rounded-[10px] surface-instrument transition-colors active:scale-[0.98] min-w-0",
                        isActive && "border-foreground/30 bg-foreground/[0.06]"
                      )}
                    >
                      <item.icon className="h-4 w-4 text-foreground shrink-0" />
                      <div className="min-w-0 w-full">
                        <p className="text-xs font-semibold text-foreground leading-tight truncate">{tr(item.name)}</p>
                        <p className="text-[9px] text-muted-foreground mt-0.5 leading-tight truncate">{tr(item.desc)}</p>
                      </div>
                    </Link>
                  )
                })}
              </div>

              {/* Quick Hardware Toggles */}
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    triggerHapticImpact(ImpactStyle.Light)
                    setPrivacyMode(!isPrivacyMode)
                  }}
                  className={cn(
                    "min-h-[44px] flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-[9px] text-[10px] font-mono uppercase font-semibold border transition-colors cursor-pointer",
                    isPrivacyMode
                      ? "bg-foreground text-background border-foreground"
                      : "surface-instrument text-foreground"
                  )}
                >
                  {isPrivacyMode ? <Shield className="h-3.5 w-3.5" /> : <ShieldOff className="h-3.5 w-3.5 opacity-60" />}
                  <span>{isPrivacyMode ? tr("Hidden") : tr("Privacy")}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    triggerHapticImpact(ImpactStyle.Light)
                    setTheme(theme === "dark" ? "light" : "dark")
                  }}
                  className="min-h-[44px] flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-[9px] surface-instrument text-[10px] font-mono uppercase font-semibold text-foreground cursor-pointer"
                >
                  {theme === "dark" ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
                  <span>{theme === "dark" ? tr("Dark") : tr("Light")}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    triggerHapticImpact(ImpactStyle.Light)
                    setIsMoreOpen(false)
                    setSettingsOpen(true)
                  }}
                  className="min-h-[44px] flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-[9px] surface-elevated text-[10px] font-mono uppercase font-semibold text-foreground cursor-pointer"
                >
                  <Sliders className="h-3.5 w-3.5" />
                  <span>{tr("Settings")}</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Only mount & hydrate the 94KB Settings Modal when opened */}
      {isSettingsOpen && (
        <SystemSettingsModal open={isSettingsOpen} onOpenChange={setSettingsOpen} />
      )}
    </>
  )
}
