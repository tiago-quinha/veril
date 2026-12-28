"use client"

import React, { useState, useEffect, useMemo } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { 
  Calendar, 
  CalendarDays,
  CalendarRange,
  RotateCw,
  Clock,
  Check, 
  Sliders, 
  Smartphone, 
  Copy, 
  Apple, 
  Search, 
  Building, 
  LayoutGrid, 
  ArrowRight, 
  ArrowLeft, 
  Sparkles, 
  Upload 
} from "lucide-react"
import { LegerLogo } from "@/components/LegerLogo"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useRouter } from "next/navigation"
import { useSystem } from "@/lib/SystemContext"
import { supabase } from "@/lib/supabase"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { getProPrice, formatCurrency } from "@/lib/format"
import { Capacitor, registerPlugin } from "@capacitor/core"
import { PRESET_BANK_APPS } from "@/lib/banking-apps-registry"

const HABIT_PRESETS = [
  { id: "groceries", name: "Supermarkets & Groceries", desc: "Supermarkets, grocery stores, food markets", category: "Food", keywords: ["Supermarket", "Grocery", "Market", "Food", "Store"] },
  { id: "dining", name: "Dining & Takeout", desc: "Restaurants, cafes, bakeries, food delivery", category: "Food", keywords: ["Restaurant", "Cafe", "Coffee", "Bakery", "Bistro", "Food"] },
  { id: "transport", name: "Transit & Rideshare", desc: "Public transit, subway, trains, rideshare", category: "Transport", keywords: ["Transit", "Metro", "Train", "Bus", "Taxi", "Rideshare"] },
  { id: "fuel", name: "Gas & Fuel", desc: "Gas stations, fuel pumps, EV charging", category: "Gas", keywords: ["Gas", "Fuel", "Petrol", "Station", "Oil"] },
  { id: "housing", name: "Utilities & Bills", desc: "Electricity, water, internet, phone", category: "Housing", keywords: ["Electric", "Water", "Energy", "Utility", "Internet", "Telecom"] },
  { id: "entertainment", name: "Media & Subscriptions", desc: "Streaming, digital services, gaming", category: "Entertainment", keywords: ["Subscription", "Media", "Digital", "Streaming"] },
]

const ONBOARDING_BANK_APPS = [
  { id: "revolut", name: "Revolut", type: "Digital / Multi-Currency", domain: "revolut.com" },
  { id: "santander", name: "Santander", type: "Global Banking", domain: "santander.pt" },
  { id: "chase", name: "Chase Bank", type: "US / Global", domain: "chase.com" },
  { id: "mbway", name: "MB WAY", type: "Instant Mobile", domain: "www.mbway.pt" },
  { id: "n26", name: "N26", type: "Digital Bank", domain: "n26.com" },
  { id: "wise", name: "Wise", type: "Multi-Currency / FX", domain: "wise.com" },
  { id: "apple_pay", name: "Apple Wallet / Pay", type: "Universal Cards", domain: "apple.com", isApple: true },
  { id: "amex", name: "American Express", type: "Credit / Global", domain: "americanexpress.com" },
  { id: "cgd", name: "Caixa Geral", type: "Portugal / EU", domain: "cgd.pt" },
  { id: "millennium", name: "Millennium bcp", type: "Portugal / EU", domain: "millenniumbcp.pt" },
  { id: "monzo", name: "Monzo", type: "UK / Digital", domain: "monzo.com" },
  { id: "nubank", name: "Nubank", type: "LATAM / Digital", domain: "nubank.com.br" },
  { id: "bofa", name: "Bank of America", type: "US / Consumer", domain: "bankofamerica.com" },
  { id: "activobank", name: "ActivoBank", type: "Digital / Portugal", domain: "activobank.pt" },
  { id: "novobanco", name: "Novo Banco", type: "Portugal / EU", domain: "novobanco.pt" },
  { id: "bbva", name: "BBVA", type: "Spain / LATAM", domain: "bbva.es" },
]

function BankIconBadge({ domain, name, isApple }: { domain?: string; name: string; isApple?: boolean }) {
  const [hasError, setHasError] = useState(false)
  if (isApple) {
    return (
      <div className="h-8 w-8 rounded-lg bg-secondary/50 border border-border shrink-0 flex items-center justify-center p-1 text-foreground shadow-sm">
        <Apple className="h-4 w-4" />
      </div>
    )
  }
  if (domain && !hasError) {
    return (
      <div className="h-8 w-8 rounded-lg bg-secondary/40 border border-border shrink-0 flex items-center justify-center p-1 overflow-hidden shadow-xs relative">
        <img
          src={`https://www.google.com/s2/favicons?domain=${domain}&sz=128`}
          alt={name}
          loading="eager"
          className="h-full w-full object-contain rounded-xs"
          onError={() => setHasError(true)}
        />
      </div>
    )
  }
  return (
    <div className="h-8 w-8 rounded-lg bg-secondary/50 border border-border shrink-0 flex items-center justify-center font-mono text-[10px] font-bold uppercase text-foreground shadow-xs">
      {name.slice(0, 2).toUpperCase()}
    </div>
  )
}

export function OnboardingView() {
  const router = useRouter()
  const { user, refreshData, currencySymbol, isPro, profile, refreshProfile, claimProDiscount, currency } = useSystem()
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1)
  const [yapLevel, setYapLevel] = useState<"concise" | "standard" | "verbose">("standard")
  const [deviceOs, setDeviceOs] = useState<"ios" | "android">("ios")
  const [step4SubStage, setStep4SubStage] = useState<"apps" | "device">("apps")
  const [iosStage, setIosStage] = useState<0 | 1>(0)
  const [showProOffer, setShowProOffer] = useState(false)
  const [selectedBankApps, setSelectedBankApps] = useState<string[]>([])
  const [installedApps, setInstalledApps] = useState<{ name: string; packageName: string; isFinance: boolean }[]>([])
  const [isLoadingNativeApps, setIsLoadingNativeApps] = useState<boolean>(() => {
    if (typeof window !== "undefined") {
      return Boolean((window as any).Capacitor?.isNativePlatform?.() || (window as any).Capacitor?.platform === "android")
    }
    return false
  })
  const [appScopeTab, setAppScopeTab] = useState<"finance" | "all">("finance")
  const [searchQuery, setSearchQuery] = useState("")

  // Scan real installed apps on Android device via Capacitor LegerBankSync
  useEffect(() => {
    if (typeof window !== "undefined" && Capacitor.isNativePlatform()) {
      const BankSync = registerPlugin<any>("LegerBankSync")
      if (BankSync) {
        setIsLoadingNativeApps(true)

        // Immediately check & prompt for Android notification listener permission
        BankSync.isNotificationAccessGranted().then((res: any) => {
          if (!res?.granted) {
            BankSync.openNotificationAccessSettings().catch(() => {})
          }
        }).catch(() => {})

        BankSync.getInstalledApps().then((res: any) => {
          if (res?.apps && Array.isArray(res.apps)) {
            const sorted = [...res.apps].sort((a: any, b: any) => {
              if (a.isFinance && !b.isFinance) return -1
              if (!a.isFinance && b.isFinance) return 1
              return a.name.localeCompare(b.name)
            })
            setInstalledApps(sorted)
          }
        }).catch((err: any) => {
          console.error("Failed to load native apps in onboarding:", err)
        }).finally(() => {
          setIsLoadingNativeApps(false)
        })

        BankSync.getSelectedBankPackages().then((res: any) => {
          if (res?.packages && Array.isArray(res.packages) && res.packages.length > 0) {
            setSelectedBankApps(res.packages)
          }
        }).catch(() => {})
      }
    }
  }, [])

  const displayBanks = useMemo(() => {
    if (installedApps.length > 0) {
      let list = appScopeTab === "finance" 
        ? installedApps.filter(app => app.isFinance)
        : installedApps

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase()
        list = list.filter(app => app.name.toLowerCase().includes(q) || app.packageName.toLowerCase().includes(q))
      }

      return list.map(app => {
        const matchingPreset = PRESET_BANK_APPS.find(p => p.package === app.packageName || p.name.toLowerCase() === app.name.toLowerCase())
        return {
          id: app.packageName,
          name: app.name,
          package: app.packageName,
          type: app.isFinance ? "Finance / Bank" : "Device App",
          domain: matchingPreset?.domain || "app",
          isFinance: app.isFinance
        }
      })
    }

    let list = [...PRESET_BANK_APPS]
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase()
      list = list.filter(app => app.name.toLowerCase().includes(q) || app.package.toLowerCase().includes(q))
    }
    return list.map(b => ({
      id: b.id,
      name: b.name,
      package: b.package,
      type: b.region,
      domain: b.domain,
      isFinance: true
    }))
  }, [installedApps, appScopeTab, searchQuery])

  const toggleBankSelection = (id: string, pkg?: string) => {
    const isCurrentlySelected = selectedBankApps.includes(id) || (pkg ? selectedBankApps.includes(pkg) : false)
    const newSel = isCurrentlySelected
      ? selectedBankApps.filter(item => item !== id && (!pkg || item !== pkg))
      : [...selectedBankApps, pkg || id]
    setSelectedBankApps(newSel)
    if (typeof window !== "undefined") {
      localStorage.setItem(`leger_monitored_banks_${user?.id || "default"}`, JSON.stringify(newSel))
    }
    if (Capacitor.isNativePlatform()) {
      const BankSync = registerPlugin<any>("LegerBankSync")
      BankSync?.setSelectedBankPackages({ packages: newSel }).catch(() => {})
    }
  }

  // Pricing calculations for €2.50 / 50% introductory rate
  const decimals = currency === "JPY" ? 0 : 2
  const proPriceObj = getProPrice(currency)
  const fullAmount = parseFloat(proPriceObj.amount)
  const halfAmount = fullAmount / 2
  const fullPriceFormatted = formatCurrency(fullAmount, currency, decimals)
  const halfPriceFormatted = formatCurrency(halfAmount, currency, decimals)

  const handleProceedFromStep4 = async () => {
    // Save selections and initialize sync context
    if (Capacitor.isNativePlatform()) {
      const BankSync = registerPlugin<any>("LegerBankSync")
      const targetId = await getUserId()
      BankSync?.setSelectedBankPackages({ packages: selectedBankApps, userId: targetId }).catch(() => {})
      BankSync?.setSyncContext({ userId: targetId, baseUrl: "https://leger-os.vercel.app" }).catch(() => {})
      
      // Ensure notification access permission is verified/prompted
      try {
        const perm = await BankSync?.isNotificationAccessGranted()
        if (!perm?.granted) {
          await BankSync?.openNotificationAccessSettings()
        }
      } catch {}
    }
    setShowProOffer(true)
  }

  useEffect(() => {
    if (typeof window !== "undefined") {
      const ua = navigator.userAgent || ""
      if (/iPhone|iPad|iPod|Macintosh/i.test(ua)) {
        setDeviceOs("ios")
      } else if (/Android/i.test(ua)) {
        setDeviceOs("android")
      }
    }
  }, [])

  const baseUrl = typeof window !== 'undefined' 
    ? window.location.origin 
    : 'https://leger-os.vercel.app'
  const productionEndpoint = `${baseUrl}/api/transactions/device-push?userId=${user?.id || ""}`

  useEffect(() => {
    if (profile?.ai_yap_level) {
      setYapLevel(profile.ai_yap_level)
    }
  }, [profile])

  // Step 1: Paycheck Keyword & Target Curves
  const [cycleMode, setCycleMode] = useState<"keyword" | "monthly">("keyword")
  const [paycheckFrequency, setPaycheckFrequency] = useState<"monthly" | "biweekly" | "weekly" | "calendar">("monthly")
  const [keyword, setKeyword] = useState("")
  const [targetIncome, setTargetIncome] = useState("")
  const [targetSpend, setTargetSpend] = useState("")

  // Step 2: Habits
  const [selectedHabits, setSelectedHabits] = useState<string[]>(["groceries", "transport", "housing"])
  const [categories, setCategories] = useState<any[]>([])

  useEffect(() => {
    supabase.from("categories").select("*").then(({ data }) => {
      if (data) setCategories(data)
    })
  }, [])

  const getUserId = async () => {
    if (user?.id) return user.id
    const { data: { user: authUser } } = await supabase.auth.getUser()
    return authUser?.id
  }

  const handleCompleteOnboarding = async (targetUrl: string) => {
    const targetId = await getUserId()
    if (targetId) {
      await supabase.from("profiles").update({ 
        onboarding_completed: true,
        subscription_tier: "PRO",
      }).eq("id", targetId)
    }
    window.location.href = targetUrl
  }

  const handleCompleteStep1 = (e: React.FormEvent) => {
    e.preventDefault()
    setStep(2)
    // Save in background immediately without blocking UI
    getUserId().then((targetId) => {
      if (!targetId) return
      const isCal = cycleMode === "monthly" || paycheckFrequency === "calendar"
      const finalKw = isCal ? "MONTHLY" : (keyword.trim() || "SALARY")
      supabase.from("profiles").update({ 
        paycheck_keyword: finalKw,
        paycheck_frequency: isCal ? "calendar" : paycheckFrequency,
        target_monthly_income: parseFloat(targetIncome) || 2500,
        target_monthly_spend: parseFloat(targetSpend) || 1500
      }).eq("id", targetId)
    })
  }

  const toggleHabit = (id: string) => {
    if (selectedHabits.includes(id)) {
      setSelectedHabits(selectedHabits.filter(h => h !== id))
    } else {
      setSelectedHabits([...selectedHabits, id])
    }
  }

  const handleSeedAndProceed = () => {
    setStep(3)
    // Seed rules in background immediately without blocking UI
    getUserId().then((targetId) => {
      if (selectedHabits.length > 0 && categories.length > 0) {
        for (const habitId of selectedHabits) {
          const habit = HABIT_PRESETS.find(h => h.id === habitId)
          if (habit) {
            const matchedCategory = categories.find(c => c.name.toLowerCase().includes(habit.category.toLowerCase())) || categories[0]
            if (matchedCategory) {
              for (const kw of habit.keywords) {
                supabase.from("merchant_rules").upsert({
                  keyword: kw,
                  category_id: matchedCategory.id,
                  user_id: targetId || undefined
                }, { onConflict: "user_id,keyword", ignoreDuplicates: true })
              }
            }
          }
        }
      }
    })
  }

  const handleCompleteStep3 = () => {
    setStep(4)
    // Save AI configuration in background immediately without blocking UI
    getUserId().then((targetId) => {
      if (targetId) {
        supabase.from("profiles").update({ 
          ai_yap_level: yapLevel
        }).eq("id", targetId).then(() => {
          refreshProfile()
        })
      }
    })

    // Pre-trigger app scanning and permission check on Android immediately
    if (typeof window !== "undefined" && Capacitor.isNativePlatform()) {
      const BankSync = registerPlugin<any>("LegerBankSync")
      if (BankSync) {
        setIsLoadingNativeApps(true)
        BankSync.getInstalledApps().then((res: any) => {
          if (res?.apps && Array.isArray(res.apps)) {
            const sorted = [...res.apps].sort((a: any, b: any) => {
              if (a.isFinance && !b.isFinance) return -1
              if (!a.isFinance && b.isFinance) return 1
              return a.name.localeCompare(b.name)
            })
            setInstalledApps(sorted)
          }
        }).catch(() => {}).finally(() => {
          setIsLoadingNativeApps(false)
        })

        BankSync.isNotificationAccessGranted().then((res: any) => {
          if (!res?.granted) {
            BankSync.openNotificationAccessSettings().catch(() => {})
          }
        }).catch(() => {})
      }
    }
  }

  // Promo toggle for complimentary community tester campaigns (free PRO until end of September 2026).
  const isEarlyBetaPromoActive = true

  return (
    <div className="h-dvh max-h-dvh overflow-hidden flex flex-col justify-start p-4 sm:p-5 max-w-lg mx-auto select-none">
      {/* Sleek Top Navigation Bar */}
      <header className="w-full shrink-0 space-y-3 pt-1">
        <div className="flex items-center justify-between">
          {step > 1 ? (
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setStep((prev) => Math.max(1, prev - 1) as any)}
                className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Back</span>
              </button>
              <div className="h-3.5 w-px bg-border/60" />
              <div className="flex items-center gap-1.5">
                <LegerLogo size={18} variant="blade" />
                <span className="font-black text-xs tracking-wider uppercase text-foreground">VERIL</span>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <LegerLogo size={20} variant="blade" />
              <span className="font-black text-xs tracking-wider uppercase text-foreground">VERIL</span>
            </div>
          )}
          
          <div className="text-xs font-mono font-medium text-muted-foreground">
            Step {step} of 4
          </div>
        </div>

        {/* Clean Segmented Progress Indicator */}
        <div className="grid grid-cols-4 gap-1.5">
          {[1, 2, 3, 4].map((s) => {
            const isActive = step === s
            const isCompleted = step > s
            return (
              <div 
                key={s} 
                className="h-1 rounded-full bg-secondary/80 overflow-hidden transition-all duration-300"
              >
                <div 
                  className={cn(
                    "h-full w-full transition-all duration-300",
                    isActive 
                      ? "bg-foreground shadow-xs" 
                      : isCompleted 
                        ? "bg-foreground/60" 
                        : "bg-transparent"
                  )} 
                />
              </div>
            )
          })}
        </div>
      </header>

      {/* Main Stage Content - Natural Top-Down Flow with Pinned Bottom CTA */}
      <main className="w-full flex-1 flex flex-col justify-between min-h-0 py-2 sm:py-3">
        <AnimatePresence mode="wait">
          {step === 1 && (
            <motion.div
              key="step1"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
              className="h-full w-full flex flex-col justify-between min-h-0"
            >
              <form onSubmit={handleCompleteStep1} className="h-full w-full flex flex-col justify-between min-h-0">
                <div className="w-full space-y-4 sm:space-y-5 min-h-0">
                  {/* Question Header - LEGER_OS Aesthetic */}
                  <div className="w-full space-y-1.5 shrink-0 pt-1">
                    <h1 className="w-full text-[clamp(1.5rem,6.5vw,2.15rem)] font-extrabold tracking-tighter uppercase text-foreground leading-[1.05] break-words">
                      How often do you get paid?
                    </h1>
                    <p className="w-full text-[clamp(0.8rem,3.2vw,0.92rem)] text-muted-foreground leading-relaxed break-words">
                      Organize your burn rate around real paycheck cycles instead of calendar months.
                    </p>
                  </div>

                  {/* 1-Column Vertical Cadence Selection Stack with Smooth Sliding Highlight */}
                  <div className="w-full space-y-2.5 sm:space-y-3">
                    {[
                      {
                        id: "monthly",
                        title: "Monthly Paycheck",
                        tag: "Popular",
                        desc: "Once a month (e.g. 25th or last business day)",
                        icon: CalendarDays,
                        isCalendar: false,
                      },
                      {
                        id: "biweekly",
                        title: "Bi-Weekly",
                        tag: "14 Days",
                        desc: "Every two weeks (e.g. alternating Fridays)",
                        icon: RotateCw,
                        isCalendar: false,
                      },
                      {
                        id: "weekly",
                        title: "Weekly",
                        tag: "7 Days",
                        desc: "Every week on a scheduled weekday",
                        icon: Clock,
                        isCalendar: false,
                      },
                      {
                        id: "calendar",
                        title: "Calendar Month",
                        tag: "1st Reset",
                        desc: "Fixed reset from 1st to 30th/31st of the month",
                        icon: CalendarRange,
                        isCalendar: true,
                      },
                    ].map((cadence) => {
                      const isSelected = cadence.id === "calendar" 
                        ? cycleMode === "monthly" || paycheckFrequency === "calendar"
                        : cycleMode === "keyword" && paycheckFrequency === cadence.id

                      const IconComp = cadence.icon

                      return (
                        <motion.div
                          key={cadence.id}
                          whileTap={{ scale: 0.985 }}
                          onClick={() => {
                            if (cadence.isCalendar) {
                              setCycleMode("monthly")
                              setPaycheckFrequency("calendar")
                            } else {
                              setCycleMode("keyword")
                              setPaycheckFrequency(cadence.id as any)
                            }
                          }}
                          className={cn(
                            "relative w-full p-3.5 sm:p-4 border text-left cursor-pointer transition-colors flex items-center justify-between gap-3.5 rounded-xl select-none",
                            isSelected 
                              ? "border-foreground/80 text-foreground shadow-xs" 
                              : "bg-card/40 border-border/70 hover:border-border hover:bg-secondary/20 text-muted-foreground"
                          )}
                        >
                          {isSelected && (
                            <motion.div
                              layoutId="active-cadence-highlight"
                              className="absolute inset-0 rounded-xl bg-secondary/70 border border-foreground ring-1 ring-foreground/20 shadow-xs pointer-events-none z-0"
                              transition={{ type: "spring", stiffness: 450, damping: 35 }}
                            />
                          )}

                          <div className="relative z-10 flex items-center gap-3.5 min-w-0 flex-1">
                            <div className={cn(
                              "h-9.5 w-9.5 rounded-lg border flex items-center justify-center shrink-0 transition-all duration-200",
                              isSelected 
                                ? "bg-foreground text-background border-foreground shadow-xs scale-105" 
                                : "bg-secondary/40 border-border/60 text-muted-foreground"
                            )}>
                              <IconComp className="h-4.5 w-4.5" />
                            </div>

                            <div className="space-y-0.5 min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <span className={cn("text-[clamp(0.85rem,3.6vw,1.02rem)] font-semibold tracking-tight truncate", isSelected ? "text-foreground font-bold" : "text-foreground/90")}>
                                  {cadence.title}
                                </span>
                                <span className={cn(
                                  "text-[10px] font-sans font-medium h-[18px] px-2 rounded-md border transition-colors shrink-0 grid place-items-center leading-none select-none",
                                  isSelected ? "bg-foreground/10 border-foreground/30 text-foreground font-semibold" : "bg-secondary/60 border-border/60 text-muted-foreground"
                                )}>
                                  {cadence.tag}
                                </span>
                              </div>
                              <p className="text-[clamp(0.72rem,2.9vw,0.85rem)] text-muted-foreground leading-snug truncate">
                                {cadence.desc}
                              </p>
                            </div>
                          </div>

                          <div className="relative z-10">
                            <div className={cn(
                              "h-4 w-4 rounded-full flex items-center justify-center shrink-0 border transition-all duration-200",
                              isSelected 
                                ? "bg-foreground border-foreground text-background scale-110" 
                                : "border-border/80 bg-background"
                            )}>
                              {isSelected && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                            </div>
                          </div>
                        </motion.div>
                      )
                    })}
                  </div>

                  {/* Form Details: Deposit Keyword & Baseline Targets */}
                  <div className="w-full space-y-3">
                    {paycheckFrequency !== "calendar" && cycleMode !== "monthly" && (
                      <div className="w-full space-y-1.5 p-3.5 bg-secondary/20 border border-border/60 rounded-xl">
                        <Label htmlFor="paycheck" className="text-[clamp(0.75rem,3vw,0.82rem)] font-medium text-foreground block">
                          Deposit Keyword
                        </Label>
                        <Input
                          id="paycheck"
                          value={keyword}
                          onChange={(e) => setKeyword(e.target.value)}
                          placeholder="e.g. Salary, Paycheck, Payroll..."
                          className="h-10 bg-background border-border/70 text-[clamp(0.82rem,3.4vw,0.92rem)] rounded-lg"
                        />
                        <span className="text-[10.5px] text-muted-foreground block">
                          Deposits matching this word start each cycle automatically.
                        </span>
                      </div>
                    )}

                    {/* Target Income & Spending Inputs */}
                    <div className="w-full grid grid-cols-2 gap-3 sm:gap-3.5">
                      <div className="space-y-1.5 p-3.5 bg-secondary/20 border border-border/60 rounded-xl">
                        <Label htmlFor="targetIncome" className="text-[clamp(0.75rem,3vw,0.82rem)] font-medium text-foreground block truncate">
                          Monthly Income
                        </Label>
                        <div className="relative">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-[clamp(0.82rem,3.4vw,0.92rem)] font-medium">
                            {currencySymbol}
                          </span>
                          <Input
                            id="targetIncome"
                            type="number"
                            value={targetIncome}
                            onChange={(e) => setTargetIncome(e.target.value)}
                            placeholder="2500"
                            className="h-10 pl-7.5 bg-background border-border/70 text-[clamp(0.85rem,3.5vw,0.95rem)] font-semibold rounded-lg text-emerald-500 placeholder:text-emerald-500/50"
                          />
                        </div>
                      </div>

                      <div className="space-y-1.5 p-3.5 bg-secondary/20 border border-border/60 rounded-xl">
                        <Label htmlFor="targetSpend" className="text-[clamp(0.75rem,3vw,0.82rem)] font-medium text-foreground block truncate">
                          Monthly Budget
                        </Label>
                        <div className="relative">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-[clamp(0.82rem,3.4vw,0.92rem)] font-medium">
                            {currencySymbol}
                          </span>
                          <Input
                            id="targetSpend"
                            type="number"
                            value={targetSpend}
                            onChange={(e) => setTargetSpend(e.target.value)}
                            placeholder="1500"
                            className="h-10 pl-7.5 bg-background border-border/70 text-[clamp(0.85rem,3.5vw,0.95rem)] font-semibold rounded-lg text-foreground"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Live Safe Daily Allowance Preview */}
                    {(parseFloat(targetSpend) > 0 || parseFloat(targetIncome) > 0) && (() => {
                      const daysInCadence = paycheckFrequency === "weekly" ? 7 : paycheckFrequency === "biweekly" ? 14 : 30
                      const spendBudget = parseFloat(targetSpend) || (parseFloat(targetIncome) * 0.65) || 0
                      const dailySafe = spendBudget / daysInCadence
                      const projectedSave = Math.max(0, (parseFloat(targetIncome) || 0) - spendBudget)
                      return (
                        <div className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.1] flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <span className="text-[9px] font-mono font-bold uppercase tracking-[0.16em] text-muted-foreground block">
                              Live Safe Daily Allowance
                            </span>
                            <span className="text-[11px] text-muted-foreground">
                              {projectedSave > 0
                                ? `Projects +${currencySymbol}${projectedSave.toFixed(0)} surplus / cycle`
                                : `Across ${daysInCadence}-day paycheck cycle`}
                            </span>
                          </div>
                          <div className="text-lg font-mono font-bold text-emerald-400 tabular-nums shrink-0">
                            {currencySymbol}{dailySafe.toFixed(0)}/d
                          </div>
                        </div>
                      )
                    })()}
                  </div>
                </div>

                <div className="pt-3 mt-auto shrink-0">
                  <Button 
                    type="submit" 
                    className="w-full h-12 text-[clamp(0.85rem,3.6vw,1rem)] font-semibold rounded-xl bg-foreground text-background hover:bg-foreground/90 cursor-pointer flex items-center justify-center gap-2 shadow-sm"
                  >
                    <span>Continue to Categories</span>
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </div>
              </form>
            </motion.div>
          )}

          {step === 2 && (
            <motion.div
              key="step2"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
              className="h-full w-full flex flex-col justify-between min-h-0"
            >
              <div className="w-full space-y-2.5 min-h-0">
                <div className="w-full space-y-1.5 shrink-0 pt-1">
                  <h1 className="w-full text-[clamp(1.5rem,6.5vw,2.15rem)] font-extrabold tracking-tighter uppercase text-foreground leading-[1.05] break-words">
                    What are your regular expenses?
                  </h1>
                  <p className="w-full text-[clamp(0.8rem,3.2vw,0.92rem)] text-muted-foreground leading-relaxed break-words">
                    Select your routine spending areas to pre-load smart auto-categorization rules.
                  </p>
                </div>

                {/* 6-Card Vertical Linear Stack */}
                <div className="w-full space-y-2">
                  {HABIT_PRESETS.map((habit) => {
                    const isSelected = selectedHabits.includes(habit.id)
                    return (
                      <motion.div
                        key={habit.id}
                        whileTap={{ scale: 0.985 }}
                        onClick={() => toggleHabit(habit.id)}
                        className={cn(
                          "w-full p-2.5 sm:p-3 border text-left cursor-pointer transition-all flex items-center justify-between rounded-xl select-none",
                          isSelected 
                            ? "bg-secondary/60 border-foreground ring-1 ring-foreground shadow-xs" 
                            : "bg-card/40 border-border/70 hover:border-border hover:bg-secondary/20 text-muted-foreground"
                        )}
                      >
                        <div className="space-y-0.5 pr-2 min-w-0">
                          <div className="text-[clamp(0.85rem,3.6vw,1.02rem)] font-semibold text-foreground truncate">
                            {habit.name}
                          </div>
                          <p className="text-[clamp(0.72rem,2.9vw,0.85rem)] text-muted-foreground leading-snug truncate">
                            {habit.desc}
                          </p>
                        </div>

                        <div className={cn(
                          "h-4 w-4 rounded flex items-center justify-center shrink-0 border transition-all duration-200",
                          isSelected 
                            ? "bg-foreground border-foreground text-background scale-110" 
                            : "border-border/80 bg-background"
                        )}>
                          {isSelected && <Check className="h-3 w-3 stroke-[3]" />}
                        </div>
                      </motion.div>
                    )
                  })}
                </div>
              </div>

              <div className="pt-2 mt-auto shrink-0">
                <Button 
                  onClick={handleSeedAndProceed} 
                  className="w-full h-11 sm:h-12 text-[clamp(0.85rem,3.6vw,1rem)] font-semibold rounded-xl bg-foreground text-background hover:bg-foreground/90 cursor-pointer flex items-center justify-center gap-2 shadow-sm"
                >
                  <span>Continue to AI Calibration</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </motion.div>
          )}

          {step === 3 && (
            <motion.div
              key="step3"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
              className="h-full w-full flex flex-col justify-between min-h-0"
            >
              <div className="w-full space-y-3 min-h-0">
                <div className="w-full space-y-1.5 shrink-0 pt-1">
                  <h1 className="w-full text-[clamp(1.5rem,6.5vw,2.15rem)] font-extrabold tracking-tighter uppercase text-foreground leading-[1.05] break-words">
                    How detailed should your AI advisor be?
                  </h1>
                  <p className="w-full text-[clamp(0.8rem,3.2vw,0.92rem)] text-muted-foreground leading-relaxed break-words">
                    Choose the depth for automated cash flow briefs and spending audits.
                  </p>
                </div>

                <div className="w-full space-y-2.5">
                  {[
                    {
                      id: "concise",
                      title: "Concise & Direct",
                      tag: "Fast",
                      desc: "Quick bullet points and rapid data-dense summaries without extra commentary.",
                    },
                    {
                      id: "standard",
                      title: "Balanced Advisor",
                      tag: "Recommended",
                      desc: "Standard balance of numbers, helpful context, and actionable recommendations.",
                    },
                    {
                      id: "verbose",
                      title: "Detailed Financial Analyst",
                      tag: "Deep Audit",
                      desc: "Comprehensive statistical breakdowns, multi-cycle trends, and thorough variance diagnosis.",
                    },
                  ].map((opt) => {
                    const isSel = yapLevel === opt.id
                    return (
                      <motion.div
                        key={opt.id}
                        whileTap={{ scale: 0.985 }}
                        onClick={() => setYapLevel(opt.id as any)}
                        className={cn(
                          "relative w-full p-3 border text-left cursor-pointer transition-colors flex items-start justify-between rounded-xl select-none",
                          isSel 
                            ? "border-foreground/80 text-foreground shadow-xs" 
                            : "bg-card/40 border-border/70 hover:border-border hover:bg-secondary/20 text-muted-foreground"
                        )}
                      >
                        {isSel && (
                          <motion.div
                            layoutId="active-ai-highlight"
                            className="absolute inset-0 rounded-xl bg-secondary/70 border border-foreground ring-1 ring-foreground/20 shadow-xs pointer-events-none z-0"
                            transition={{ type: "spring", stiffness: 450, damping: 35 }}
                          />
                        )}

                        <div className="relative z-10 space-y-0.5 pr-2 flex-1">
                          <div className="flex items-center gap-2">
                            <span className={cn("text-[clamp(0.85rem,3.6vw,1.02rem)] font-semibold", isSel ? "text-foreground font-bold" : "text-foreground/90")}>
                              {opt.title}
                            </span>
                            <span className={cn(
                              "text-[10px] font-sans font-medium h-[18px] px-2 rounded-md border transition-colors shrink-0 grid place-items-center leading-none select-none",
                              isSel ? "border-foreground/40 bg-foreground/10 text-foreground font-semibold" : "border-border text-muted-foreground"
                            )}>
                              {opt.tag}
                            </span>
                          </div>
                          <p className="text-[clamp(0.72rem,2.9vw,0.85rem)] text-muted-foreground leading-snug">
                            {opt.desc}
                          </p>
                        </div>

                        <div className="relative z-10">
                          <div className={cn(
                            "h-4 w-4 rounded-full flex items-center justify-center shrink-0 mt-0.5 border transition-all duration-200",
                            isSel 
                              ? "bg-foreground border-foreground text-background scale-110" 
                              : "border-border/80 bg-background"
                          )}>
                            {isSel && <Check className="h-3 w-3 stroke-[3]" />}
                          </div>
                        </div>
                      </motion.div>
                    )
                  })}
                </div>
              </div>

              <div className="pt-2 mt-auto shrink-0">
                <Button 
                  onClick={handleCompleteStep3} 
                  className="w-full h-11 sm:h-12 text-[clamp(0.85rem,3.6vw,1rem)] font-semibold rounded-xl bg-foreground text-background hover:bg-foreground/90 cursor-pointer flex items-center justify-center gap-2 shadow-sm"
                >
                  <span>Continue to Sync</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </motion.div>
          )}

          {step === 4 && (
            <motion.div
              key="step4"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
              className="h-full w-full flex flex-col justify-between min-h-0"
            >
              <AnimatePresence mode="wait">
                {!showProOffer ? (
                  deviceOs === "android" && step4SubStage === "apps" ? (
                    <motion.div
                      key="step4-apps-stage"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      className="h-full w-full flex flex-col justify-between min-h-0 space-y-3.5"
                    >
                      <div className="space-y-3.5 min-h-0 flex-1 flex flex-col">
                        <div className="space-y-1.5 shrink-0 pt-1">
                          <div className="flex items-center justify-between gap-2">
                            <h1 className="w-full text-[clamp(1.5rem,6.5vw,2.15rem)] font-extrabold tracking-tighter uppercase text-foreground leading-[1.05] break-words">
                              Select Banking Apps
                            </h1>
                            <span className="text-[10px] font-sans font-medium h-[18px] px-2 rounded-md border transition-colors shrink-0 grid place-items-center leading-none select-none bg-foreground/10 border-foreground/30 text-foreground font-semibold">
                              {selectedBankApps.length} Selected
                            </span>
                          </div>
                          <p className="w-full text-[clamp(0.8rem,3.2vw,0.92rem)] text-muted-foreground leading-relaxed break-words">
                            Choose payment apps to monitor for real-time transaction alerts on Android.
                          </p>
                        </div>

                        {/* OS Switcher with Sliding Highlight */}
                        <div className="grid grid-cols-2 p-1 bg-secondary/40 border border-border/70 rounded-xl relative shrink-0">
                          <button
                            type="button"
                            onClick={() => setDeviceOs("ios")}
                            className="relative py-2 text-xs font-medium rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer text-muted-foreground hover:text-foreground z-10 select-none"
                          >
                            <Apple className="h-3.5 w-3.5 text-muted-foreground" />
                            <span className="text-muted-foreground">Apple iOS</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeviceOs("android")}
                            className="relative py-2 text-xs font-medium rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer text-muted-foreground hover:text-foreground z-10 select-none"
                          >
                            <motion.div
                              layoutId="active-os-highlight"
                              className="absolute inset-0 rounded-lg bg-foreground text-background shadow-xs pointer-events-none z-[-1]"
                              transition={{ type: "spring", stiffness: 450, damping: 35 }}
                            />
                            <Smartphone className="h-3.5 w-3.5 text-background" />
                            <span className="text-background font-semibold">Android Native</span>
                          </button>
                        </div>

                        {/* Search Bar */}
                        <div className="relative shrink-0">
                          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground/60" />
                          <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Search banking apps..."
                            className="w-full h-10 pl-8 pr-3 text-xs bg-secondary/30 border border-border/70 rounded-xl text-foreground placeholder:text-muted-foreground/50 focus:outline-none focus:border-foreground"
                          />
                        </div>

                        {/* Bank App Cards Grid - Dynamically Fills Available Height */}
                        <div className="grid grid-cols-2 gap-2 flex-1 min-h-[220px] overflow-y-auto pr-1">
                          {displayBanks.map((app, index) => {
                            const isSelected = selectedBankApps.includes(app.id) || (app.package ? selectedBankApps.includes(app.package) : false)
                            return (
                              <motion.div
                                key={`${app.id || app.package || 'bank'}-${index}`}
                                whileTap={{ scale: 0.985 }}
                                onClick={() => toggleBankSelection(app.id, app.package)}
                                className={cn(
                                  "p-2.5 border text-left cursor-pointer transition-all flex items-center justify-between rounded-xl select-none h-fit",
                                  isSelected 
                                    ? "bg-secondary/60 border-foreground ring-1 ring-foreground shadow-xs" 
                                    : "bg-card/40 border-border/70 hover:border-border hover:bg-secondary/20 text-muted-foreground"
                                )}
                              >
                                <div className="flex items-center gap-2 min-w-0 pr-1 truncate">
                                  <BankIconBadge domain={app.domain} name={app.name} />
                                  <div className="space-y-0.5 truncate">
                                    <div className="text-xs font-semibold text-foreground truncate">
                                      {app.name}
                                    </div>
                                    <p className="text-[9px] text-muted-foreground truncate">
                                      {app.type}
                                    </p>
                                  </div>
                                </div>

                                <div className={cn(
                                  "h-4 w-4 rounded flex items-center justify-center shrink-0 border transition-all",
                                  isSelected ? "bg-foreground border-foreground text-background" : "border-border/80 bg-background"
                                )}>
                                  {isSelected && <Check className="h-3 w-3 stroke-[3]" />}
                                </div>
                              </motion.div>
                            )
                          })}
                        </div>
                      </div>

                      <div className="pt-2 mt-auto shrink-0">
                        <Button 
                          onClick={() => setStep4SubStage("device")} 
                          className="w-full h-12 text-[clamp(0.85rem,3.6vw,1rem)] font-semibold rounded-xl bg-foreground text-background hover:bg-foreground/90 cursor-pointer flex items-center justify-center gap-2 shadow-sm"
                        >
                          <span>Connect {selectedBankApps.length} Apps</span>
                          <ArrowRight className="h-4 w-4" />
                        </Button>
                      </div>
                    </motion.div>
                  ) : (
                    <motion.div
                      key="step4-setup"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      className="h-full w-full flex flex-col justify-between min-h-0"
                    >
                      <div className="space-y-4 min-h-0">
                        <div className="space-y-1.5 shrink-0 pt-1">
                          <div className="flex items-center justify-between gap-2">
                            <h1 className="w-full text-[clamp(1.5rem,6.5vw,2.15rem)] font-extrabold tracking-tighter uppercase text-foreground leading-[1.05] break-words">
                              Connect your device
                            </h1>
                            {deviceOs === "android" && (
                              <button
                                type="button"
                                onClick={() => setStep4SubStage("apps")}
                                className="text-xs font-medium text-muted-foreground hover:text-foreground underline cursor-pointer shrink-0"
                              >
                                ← Edit {selectedBankApps.length} Apps
                              </button>
                            )}
                          </div>
                          <p className="w-full text-[clamp(0.8rem,3.2vw,0.92rem)] text-muted-foreground leading-relaxed break-words">
                            Enable real-time transaction capture so your balance stays updated automatically.
                          </p>
                        </div>

                        {/* OS Switcher with Sliding Highlight */}
                        <div className="grid grid-cols-2 p-1 bg-secondary/40 border border-border/70 rounded-xl relative shrink-0">
                          <button
                            type="button"
                            onClick={() => setDeviceOs("ios")}
                            className="relative py-2 text-xs font-medium rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer text-muted-foreground hover:text-foreground z-10 select-none"
                          >
                            {deviceOs === "ios" && (
                              <motion.div
                                layoutId="active-os-highlight"
                                className="absolute inset-0 rounded-lg bg-foreground text-background shadow-xs pointer-events-none z-[-1]"
                                transition={{ type: "spring", stiffness: 450, damping: 35 }}
                              />
                            )}
                            <Apple className={cn("h-3.5 w-3.5", deviceOs === "ios" ? "text-background" : "text-muted-foreground")} />
                            <span className={cn(deviceOs === "ios" ? "text-background font-semibold" : "text-muted-foreground")}>Apple iOS</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeviceOs("android")}
                            className="relative py-2 text-xs font-medium rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer text-muted-foreground hover:text-foreground z-10 select-none"
                          >
                            {deviceOs === "android" && (
                              <motion.div
                                layoutId="active-os-highlight"
                                className="absolute inset-0 rounded-lg bg-foreground text-background shadow-xs pointer-events-none z-[-1]"
                                transition={{ type: "spring", stiffness: 450, damping: 35 }}
                              />
                            )}
                            <Smartphone className={cn("h-3.5 w-3.5", deviceOs === "android" ? "text-background" : "text-muted-foreground")} />
                            <span className={cn(deviceOs === "android" ? "text-background font-semibold" : "text-muted-foreground")}>Android Native</span>
                          </button>
                        </div>

                        {/* iOS or Android Content Panel */}
                        {deviceOs === "ios" ? (
                          <div className="p-4 sm:p-5 bg-card/40 border border-border/70 rounded-xl space-y-4">
                            {iosStage === 0 ? (
                              <div className="space-y-4">
                                <div className="space-y-1">
                                  <div className="flex items-center justify-between">
                                    <span className="text-xs font-semibold text-foreground">
                                      Private Webhook Endpoint
                                    </span>
                                    <span className="text-[10px] font-sans font-medium h-[18px] px-2 rounded-md border transition-colors shrink-0 grid place-items-center leading-none select-none bg-secondary/60 border-border/60 text-muted-foreground">
                                      Ready
                                    </span>
                                  </div>
                                  <p className="text-xs text-muted-foreground leading-snug">
                                    Apple Shortcuts transmits encrypted Apple Pay notifications directly to your private endpoint.
                                  </p>
                                </div>

                                <div className="p-3 bg-secondary/40 border border-border/70 rounded-lg flex items-center justify-between gap-2 font-mono text-xs">
                                  <span className="truncate text-foreground select-all font-medium">{productionEndpoint}</span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      navigator.clipboard.writeText(productionEndpoint)
                                      toast.success("Endpoint copied to clipboard!")
                                      setIosStage(1)
                                    }}
                                    className="shrink-0 p-1 hover:text-foreground text-muted-foreground transition-colors cursor-pointer"
                                    title="Copy URL"
                                  >
                                    <Copy className="h-4 w-4" />
                                  </button>
                                </div>

                                <div className="grid grid-cols-2 gap-2.5 pt-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (typeof window !== "undefined") {
                                        window.location.href = "shortcuts://"
                                      }
                                    }}
                                    className="w-full h-11 px-2 bg-secondary/50 border border-border/70 rounded-xl text-xs font-medium text-foreground hover:bg-secondary transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                                  >
                                    <Apple className="h-4 w-4" />
                                    <span>Shortcuts App</span>
                                  </button>

                                  <Button 
                                    onClick={handleProceedFromStep4} 
                                    className="w-full h-11 text-xs font-semibold rounded-xl bg-foreground text-background hover:bg-foreground/90 cursor-pointer flex items-center justify-center gap-1.5 shadow-xs"
                                  >
                                    <span>Complete</span>
                                    <ArrowRight className="h-4 w-4" />
                                  </Button>
                                </div>
                              </div>
                            ) : (
                              <div className="space-y-4">
                                <div className="flex items-center justify-between">
                                  <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                                    <Check className="h-3.5 w-3.5 text-foreground" /> Apple Shortcuts Automation
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => setIosStage(0)}
                                    className="text-[11px] text-muted-foreground hover:text-foreground underline cursor-pointer"
                                  >
                                    ← Back to URL
                                  </button>
                                </div>

                                <div className="p-3 bg-secondary/20 border border-border/60 rounded-lg space-y-1.5 text-xs text-muted-foreground leading-tight">
                                  <ol className="space-y-1 text-[11px]">
                                    <li className="flex items-start gap-1.5">
                                      <span className="font-mono font-bold text-foreground">1.</span>
                                      <span>In <strong className="text-foreground">Shortcuts</strong>, tap <strong className="text-foreground">Automation</strong> → <strong className="text-foreground">+</strong></span>
                                    </li>
                                    <li className="flex items-start gap-1.5">
                                      <span className="font-mono font-bold text-foreground">2.</span>
                                      <span>Select <strong className="text-foreground">Transaction</strong> → Card: <strong className="text-foreground">Any</strong> → <strong className="text-foreground">Run Immediately</strong></span>
                                    </li>
                                    <li className="flex items-start gap-1.5">
                                      <span className="font-mono font-bold text-foreground">3.</span>
                                      <span>Action: <strong className="text-foreground">Get Contents of URL</strong> → Method: <strong className="text-foreground">POST</strong> → Body: <strong className="text-foreground">Shortcut Input</strong></span>
                                    </li>
                                  </ol>
                                </div>

                                <Button 
                                  onClick={handleProceedFromStep4} 
                                  className="w-full h-11 text-xs font-semibold rounded-xl bg-foreground text-background hover:bg-foreground/90 cursor-pointer flex items-center justify-center gap-1.5 shadow-xs"
                                >
                                  <span>Finish Setup</span>
                                  <ArrowRight className="h-4 w-4" />
                                </Button>
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="p-4 sm:p-5 bg-card/40 border border-border/70 rounded-xl space-y-4">
                            <div className="space-y-1">
                              <span className="text-xs font-semibold text-foreground block">
                                Automated Background Notification Listener
                              </span>
                              <p className="text-xs text-muted-foreground leading-tight">
                                Passively listens for payment alerts from your selected banking apps.
                              </p>
                            </div>

                            <div className="grid grid-cols-2 gap-2 text-xs pt-0.5">
                              <div className="p-3 bg-secondary/30 border border-border/60 rounded-lg flex items-center gap-2">
                                <Check className="h-4 w-4 text-foreground shrink-0" />
                                <span className="font-medium">Zero Storage</span>
                              </div>
                              <div className="p-3 bg-secondary/30 border border-border/60 rounded-lg flex items-center gap-2">
                                <Check className="h-4 w-4 text-foreground shrink-0" />
                                <span className="font-medium">256-bit SSL</span>
                              </div>
                            </div>

                            <Button 
                              onClick={handleProceedFromStep4} 
                              className="w-full h-12 text-xs font-semibold rounded-xl bg-foreground text-background hover:bg-foreground/90 cursor-pointer flex items-center justify-center gap-2 shadow-sm"
                            >
                              <span>Enable Live Sync</span>
                              <ArrowRight className="h-4 w-4" />
                            </Button>
                          </div>
                        )}
                      </div>

                      {/* Secondary Options */}
                      <div className="flex items-center justify-center gap-3 pt-3 mt-auto shrink-0 text-center">
                        <button 
                          type="button"
                          onClick={() => handleCompleteOnboarding('/expenses')} 
                          className="px-3.5 py-2.5 bg-secondary/20 hover:bg-secondary/40 border border-border/60 rounded-xl text-muted-foreground hover:text-foreground text-xs font-medium transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Upload className="h-3.5 w-3.5 shrink-0" />
                          <span>Upload Statement (.pdf / .txt)</span>
                        </button>
                        <button 
                          type="button"
                          onClick={() => handleCompleteOnboarding('/')} 
                          className="text-xs text-muted-foreground/70 hover:text-foreground underline transition-colors cursor-pointer"
                        >
                          Skip to Dashboard →
                        </button>
                      </div>
                    </motion.div>
                  )
                ) : (isPro || isEarlyBetaPromoActive) ? (
                  /* PRO ACTIVE SCREEN (COMPLIMENTARY ACCESS FOR COMMUNITY CAMPAIGN) */
                  <motion.div
                    key="step4-pro-active"
                    initial={{ opacity: 0, scale: 0.98 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.98 }}
                    className="h-full w-full flex flex-col justify-between min-h-0 space-y-4"
                  >
                    <div className="space-y-4 min-h-0">
                      <div className="space-y-1.5 shrink-0 pt-1">
                        <div className="inline-flex items-center gap-1.5 text-[10px] font-sans font-medium text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 h-[18px] px-2 rounded-md grid place-items-center leading-none select-none w-fit">
                          <Sparkles className="h-3 w-3" />
                          <span>Early Tester Access</span>
                        </div>
                        <h1 className="w-full text-[clamp(1.5rem,6.5vw,2.15rem)] font-extrabold tracking-tighter uppercase text-foreground leading-[1.05] break-words">
                          You are all set!
                        </h1>
                        <p className="w-full text-[clamp(0.8rem,3.2vw,0.92rem)] text-muted-foreground leading-relaxed break-words">
                          Full PRO features have been activated on your account with complimentary access.
                        </p>
                      </div>

                      <div className="border border-emerald-500/30 bg-emerald-500/5 rounded-xl divide-y divide-emerald-500/15 overflow-hidden">
                        <div className="p-4 sm:p-4.5 flex items-center justify-between gap-3">
                          <div>
                            <p className="text-sm font-bold text-foreground">
                              Complimentary PRO Access
                            </p>
                            <p className="text-xs text-muted-foreground">Community Beta Tester</p>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="text-xs text-muted-foreground line-through font-mono">{fullPriceFormatted}/mo</p>
                            <p className="text-xl font-bold text-emerald-400 font-mono">
                              €0.00 <span className="text-xs font-normal">/ FREE</span>
                            </p>
                          </div>
                        </div>

                        <div className="p-4 text-xs text-muted-foreground space-y-2.5">
                          <div className="flex items-center gap-2">
                            <Check className="h-4 w-4 text-emerald-500 shrink-0" />
                            <span className="text-foreground">Real-time mobile transaction ingestion</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <Check className="h-4 w-4 text-emerald-500 shrink-0" />
                            <span className="text-foreground">AI categorization & anomaly detection</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <Check className="h-4 w-4 text-emerald-500 shrink-0" />
                            <span className="text-foreground">Adaptive cash flow forecasting</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="pt-3 mt-auto shrink-0">
                      <Button
                        onClick={() => handleCompleteOnboarding('/')}
                        className="w-full h-12 rounded-xl bg-emerald-600 text-white hover:bg-emerald-500 font-semibold text-[clamp(0.85rem,3.6vw,1rem)] cursor-pointer shadow-sm flex items-center justify-center gap-2"
                      >
                        <Sparkles className="h-4 w-4" /> Enter Veril →
                      </Button>
                    </div>
                  </motion.div>
                ) : (
                  /* PRO OFFER SCREEN (DEFAULT FOR ALL NEW USERS) */
                  <motion.div
                    key="step4-pro-offer"
                    initial={{ opacity: 0, scale: 0.98 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.98 }}
                    className="h-full w-full flex flex-col justify-between min-h-0 space-y-4"
                  >
                    <div className="space-y-4 min-h-0">
                      <div className="space-y-1.5 shrink-0 pt-1">
                        <div className="inline-flex items-center gap-1.5 text-[10px] font-sans font-medium text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 h-[18px] px-2 rounded-md grid place-items-center leading-none select-none w-fit">
                          <Sparkles className="h-3 w-3" />
                          <span>Welcome Offer · 50% Off</span>
                        </div>
                        <h1 className="w-full text-[clamp(1.5rem,6.5vw,2.15rem)] font-extrabold tracking-tighter uppercase text-foreground leading-[1.05] break-words">
                          Your workspace is ready
                        </h1>
                        <p className="w-full text-[clamp(0.8rem,3.2vw,0.92rem)] text-muted-foreground leading-relaxed break-words">
                          Real-time transaction capture and predictive cash flow modeling are powered by Veril PRO.
                        </p>
                      </div>

                      <div className="border border-emerald-500/30 bg-emerald-500/5 rounded-xl divide-y divide-emerald-500/15 overflow-hidden">
                        <div className="p-4 sm:p-4.5 flex items-center justify-between gap-3">
                          <div>
                            <p className="text-sm font-bold text-foreground">
                              First Month 50% Off
                            </p>
                            <p className="text-xs text-muted-foreground">Cancel anytime with 1 click</p>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="text-xs text-muted-foreground line-through font-mono">{fullPriceFormatted}/mo</p>
                            <p className="text-xl font-bold text-emerald-400 font-mono">
                              {halfPriceFormatted} <span className="text-xs font-normal">/ 1st mo</span>
                            </p>
                          </div>
                        </div>

                        <div className="p-4 text-xs text-muted-foreground space-y-2.5">
                          <div className="flex items-center gap-2">
                            <Check className="h-4 w-4 text-emerald-500 shrink-0" />
                            <span className="text-foreground">Real-time mobile transaction ingestion</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <Check className="h-4 w-4 text-emerald-500 shrink-0" />
                            <span className="text-foreground">AI neural ingestion & categorization</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <Check className="h-4 w-4 text-emerald-500 shrink-0" />
                            <span className="text-foreground">Adaptive recency-decay cash forecasts</span>
                          </div>
                        </div>
                      </div>

                      <p className="text-[11px] text-muted-foreground text-center">
                        Transparent tax-inclusive pricing. Renews at {fullPriceFormatted}/mo after 30 days.
                      </p>
                    </div>

                    <div className="space-y-2 pt-3 mt-auto shrink-0">
                      <Button
                        onClick={async () => {
                          try {
                            await claimProDiscount()
                          } catch {
                            toast.error("Failed to open checkout")
                          }
                        }}
                        className="w-full h-12 rounded-xl bg-emerald-600 text-white hover:bg-emerald-500 font-semibold text-[clamp(0.85rem,3.6vw,1rem)] cursor-pointer shadow-sm flex items-center justify-center gap-2"
                      >
                        <Sparkles className="h-4 w-4" /> Claim 50% Off & Launch PRO ({halfPriceFormatted})
                      </Button>

                      <button
                        type="button"
                        onClick={() => handleCompleteOnboarding('/')}
                        className="w-full text-center text-xs text-muted-foreground hover:text-foreground underline cursor-pointer py-1.5 transition-colors block"
                      >
                        Continue on Free Core Tier →
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  )
}
