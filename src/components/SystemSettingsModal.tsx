"use client"

import React, { useState, useEffect, useRef, useTransition } from "react"
import { motion, AnimatePresence, useDragControls } from "framer-motion"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useSystem } from "@/lib/SystemContext"
import { supabase } from "@/lib/supabase"
import { toast } from "sonner"
import { useTheme } from "next-themes"
import { useRouter } from "next/navigation"
import { getAIHeaders } from "@/lib/ai-client"
import { 
  Check, X, Sliders, Brain, Smartphone, Shield, ShieldOff, Sun, Moon, 
  LogOut, ShieldAlert, Copy, ChevronDown, Plus, Trash2, Search, Terminal, Zap, 
  Database, FileJson, Rocket, Landmark, Lock, CreditCard, Download, Upload, FileSpreadsheet,
  MessageSquare, Clock, CheckCircle2, AlertCircle, RefreshCw, Send, MessageCircle, Activity, Tag
} from "lucide-react"
import { VerilAIAvatar } from "@/components/ui/veril-ai-avatar"
import { AdvancedSection } from "@/components/ui/advanced-section"
import { cn } from "@/lib/utils"
import { GlowingBadge } from "@/components/unlumen-ui/glowing-badge"
import { ProLockOverlay } from "@/components/ProLockOverlay"
import { Skeleton } from "@/components/ui/skeleton"
import { CancelProModal } from "@/components/CancelProModal"
import { DeviceSyncManager } from "@/components/DeviceSyncManager"
import { SUPPORTED_CURRENCIES, SUPPORTED_LANGUAGES, getProPrice } from "@/lib/format"

const HABIT_PRESETS = [
  {
    id: "groceries",
    name: "Groceries & Supermarkets",
    desc: "Pingo Doce, Continente, Lidl, Auchan, Mercadona",
    category: "Food",
    keywords: ["Pingo Doce", "Continente", "Lidl", "Auchan", "Mercadona", "Mini Preco"]
  },
  {
    id: "dining",
    name: "Dining & Food Delivery",
    desc: "Uber Eats, Bolt Food, McDonald's, Burger King, Restaurantes",
    category: "Food",
    keywords: ["Uber Eats", "Bolt Food", "McDonalds", "Burger King", "Restaurante", "Padaria"]
  },
  {
    id: "transport",
    name: "Rideshare & Public Transit",
    desc: "Uber, Bolt, CP - Comboios, Metro, Carris",
    category: "Transport",
    keywords: ["Uber", "Bolt", "CP -", "Metro", "Carris", "Viva Viagem"]
  },
  {
    id: "fuel",
    name: "Gas & Fuel Stations",
    desc: "Galp, Repsol, BP, Prio, Cepsa",
    category: "Gas",
    keywords: ["Galp", "Repsol", "BP", "Prio", "Cepsa"]
  },
  {
    id: "housing",
    name: "Utilities & Telecom",
    desc: "EDP, Endesa, MEO, Vodafone, NOS",
    category: "Housing",
    keywords: ["EDP", "Endesa", "MEO", "Vodafone", "NOS", "IKEA"]
  },
  {
    id: "entertainment",
    name: "Media & Subscriptions",
    desc: "Netflix, Spotify, Steam, Cinema, FNAC",
    category: "Entertainment",
    keywords: ["Netflix", "Spotify", "Steam", "Cinema", "FNAC"]
  },
  {
    id: "health",
    name: "Health & Pharmacy",
    desc: "Farmácia, CUF, Lusíadas, Hospital",
    category: "Health",
    keywords: ["Farmacia", "CUF", "Lusiadas", "Hospital"]
  }
]

interface SystemSettingsModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function SystemSettingsModal({ open, onOpenChange }: SystemSettingsModalProps) {
  const sheetDragControls = useDragControls()
  const { 
    currencySymbol, 
    isPro, 
    isPaidPro,
    hasSubscription,
    proEndsAt,
    resumePro,
    formatDate,
    isLoading,
    upgradeToPro, 
    cancelPro, 
    openStripePortal,
    openStripeManageDrawer,
    isSubscriptionOnly, 
    setSubscriptionOnly,
    settingsActiveTab,
    setSettingsActiveTab,
    profile,
    user,
    isPrivacyMode,
    setPrivacyMode,
    refreshProfile,
    refreshData,
    signOut,
    openFeedbackDrawer,
    chartCurve,
    setChartCurve
  } = useSystem()

  const { theme, setTheme } = useTheme()
  const router = useRouter()
  const [activeTab, setActiveTab] = useState<string>("preferences")
  const [, startTabTransition] = useTransition()
  const loadedTabsRef = useRef<{ rules?: boolean; userTickets?: boolean; adminTickets?: boolean }>({})

  // Form states
  const [keywordInput, setKeywordInput] = useState("")
  const [cycleMode, setCycleMode] = useState<"keyword" | "monthly">("keyword")
  const [paycheckFrequencyInput, setPaycheckFrequencyInput] = useState<"monthly" | "biweekly" | "weekly" | "calendar">("monthly")
  const [targetIncomeInput, setTargetIncomeInput] = useState("2500")
  const [targetSpendInput, setTargetSpendInput] = useState("1500")
  const [currencyInput, setCurrencyInput] = useState("EUR")
  const [languageInput, setLanguageInput] = useState("en-US")
  const [aiProviderInput, setAiProviderInput] = useState("gemini")
  const [customKeyInput, setCustomKeyInput] = useState("")
  const [aiYapLevelInput, setAiYapLevelInput] = useState<"concise" | "standard" | "verbose">("standard")
  const [halfLifeDaysInput, setHalfLifeDaysInput] = useState(15)
  const [isSaving, setIsSaving] = useState(false)
  const [isCancelModalOpen, setIsCancelModalOpen] = useState(false)

  // Rules & Habits state
  const [selectedHabits, setSelectedHabits] = useState<string[]>(["groceries", "dining", "transport"])
  const [isSeeding, setIsSeeding] = useState(false)
  const [existingRules, setExistingRules] = useState<any[]>([])
  const [newRuleKw, setNewRuleKw] = useState("")
  const [newRuleCat, setNewRuleCat] = useState("")
  const [ruleSearchQuery, setRuleSearchQuery] = useState("")
  const [categories, setCategories] = useState<any[]>([])
  const [isPingingAI, setIsPingingAI] = useState(false)

  // Support Tickets State (User & Admin)
  const [userTickets, setUserTickets] = useState<any[]>([])
  const [isLoadingUserTickets, setIsLoadingUserTickets] = useState(false)
  const [adminTickets, setAdminTickets] = useState<any[]>([])
  const [adminTicketFilter, setAdminTicketFilter] = useState<"all" | "open" | "in_progress" | "resolved">("all")
  const [isLoadingAdminTickets, setIsLoadingAdminTickets] = useState(false)
  const [selectedTicketForReply, setSelectedTicketForReply] = useState<string | null>(null)
  const [adminReplyText, setAdminReplyText] = useState("")
  const [adminReplyStatus, setAdminReplyStatus] = useState<"open" | "in_progress" | "resolved">("resolved")
  const [isSubmittingReply, setIsSubmittingReply] = useState(false)

  const isSuperUser = profile?.is_admin === true || profile?.role === "admin" || profile?.role === "super_admin" || profile?.role === "super_user"

  const loadUserTickets = async () => {
    setIsLoadingUserTickets(true)
    try {
      const res = await fetch("/api/feedback")
      const data = await res.json()
      if (data.tickets) {
        setUserTickets(data.tickets)
      }
    } catch (e) {
      console.error("Failed to load user tickets:", e)
    } finally {
      setIsLoadingUserTickets(false)
    }
  }

  const loadAdminTickets = async () => {
    setIsLoadingAdminTickets(true)
    try {
      const res = await fetch(`/api/feedback?all=true&status=${adminTicketFilter}`)
      const data = await res.json()
      if (data.tickets) {
        setAdminTickets(data.tickets)
      }
    } catch (e) {
      console.error("Failed to load admin tickets:", e)
    } finally {
      setIsLoadingAdminTickets(false)
    }
  }

  const handleUpdateTicket = async (ticketId: string) => {
    if (!adminReplyText.trim()) {
      toast.error("Please enter a response message.")
      return
    }
    setIsSubmittingReply(true)
    try {
      const res = await fetch("/api/feedback", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ticketId,
          status: adminReplyStatus,
          adminReply: adminReplyText.trim()
        })
      })
      const data = await res.json()
      if (data.success) {
        toast.success("Reply submitted and ticket status updated!")
        setSelectedTicketForReply(null)
        setAdminReplyText("")
        await loadAdminTickets()
      } else {
        toast.error(data.error || "Failed to update ticket.")
      }
    } catch (e) {
      toast.error("Failed to submit reply.")
    } finally {
      setIsSubmittingReply(false)
    }
  }

  // Lazy-load heavy Settings datasets ONLY when their tab is opened (prevents 4x cascading fetch stalls on modal open)
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleOpenChange(false)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open])

  useEffect(() => {
    if (!open) return
    if ((activeTab === "habits" || activeTab === "ai") && !loadedTabsRef.current.rules) {
      loadedTabsRef.current.rules = true
      loadRulesAndCategories()
    }
    if (activeTab === "account" && !loadedTabsRef.current.userTickets) {
      loadedTabsRef.current.userTickets = true
      loadUserTickets()
    }
    if (activeTab === "devtools" && isSuperUser) {
      loadedTabsRef.current.adminTickets = true
      loadAdminTickets()
    }
  }, [open, activeTab, adminTicketFilter, isSuperUser])

  useEffect(() => {
    if (!open) return
    const VALID_TABS = new Set(["preferences", "ai", "habits", "phone", "pro", "account", "devtools"])
    if (isSubscriptionOnly) {
      setActiveTab("pro")
    } else if (settingsActiveTab && VALID_TABS.has(settingsActiveTab)) {
      setActiveTab(settingsActiveTab)
    } else {
      setActiveTab("preferences")
    }
  }, [isSubscriptionOnly, settingsActiveTab, open])

  useEffect(() => {
    if (profile) {
      const kw = profile.paycheck_keyword || "SALARY"
      const freq = (profile.paycheck_frequency || "monthly").toLowerCase()
      setPaycheckFrequencyInput(freq as any)
      if (kw === "MONTHLY" || freq === "calendar") {
        setCycleMode("monthly")
        setPaycheckFrequencyInput("calendar")
        setKeywordInput("")
      } else {
        setCycleMode("keyword")
        setKeywordInput(kw)
      }
      if (profile.target_monthly_income) setTargetIncomeInput(profile.target_monthly_income.toString())
      if (profile.target_monthly_spend) setTargetSpendInput(profile.target_monthly_spend.toString())
      if (profile.currency) setCurrencyInput(profile.currency)
      if (profile.language) setLanguageInput(profile.language)
      if (profile.ai_provider) setAiProviderInput(profile.ai_provider)
      if (profile.custom_api_key) setCustomKeyInput(profile.custom_api_key)
      if (profile.ai_yap_level) setAiYapLevelInput(profile.ai_yap_level)
      if (profile.decay_weight !== undefined && profile.decay_weight !== null) {
        const days = Math.round(Math.LN2 / Math.max(0.0001, Number(profile.decay_weight)))
        setHalfLifeDaysInput(Math.min(90, Math.max(1, days)))
      }
    }
  }, [profile, open])

  const loadRulesAndCategories = async () => {
    const [rulesRes, catsRes] = await Promise.all([
      supabase.from("merchant_rules").select("*").order("keyword"),
      supabase.from("categories").select("*").order("name")
    ])
    if (rulesRes.data) setExistingRules(rulesRes.data)
    if (catsRes.data) setCategories(catsRes.data)
  }

  const handleOpenChange = (newOpen: boolean) => {
    onOpenChange(newOpen)
    if (!newOpen) {
      setSubscriptionOnly(false)
    }
  }

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user) return
    setIsSaving(true)

    const isCal = cycleMode === "monthly" || paycheckFrequencyInput === "calendar"
    const finalKeyword = isCal ? "MONTHLY" : (keywordInput.trim() || "SALARY")
    const finalFrequency = isCal ? "calendar" : paycheckFrequencyInput
    const computedDecay = parseFloat((Math.LN2 / Math.max(1, halfLifeDaysInput)).toFixed(6))

    const { error } = await supabase
      .from("profiles")
      .update({
        paycheck_keyword: finalKeyword,
        paycheck_frequency: finalFrequency,
        target_monthly_income: parseFloat(targetIncomeInput) || 2500,
        target_monthly_spend: parseFloat(targetSpendInput) || 1500,
        currency: currencyInput,
        language: languageInput,
        ai_provider: aiProviderInput,
        custom_api_key: customKeyInput,
        decay_weight: computedDecay,
        ai_yap_level: isPro ? aiYapLevelInput : profile?.ai_yap_level || 'standard'
      })
      .eq("id", user.id)

    setIsSaving(false)
    if (error) {
      toast.error("Failed to save settings")
      console.error(error)
    } else {
      toast.success("System configuration updated!")
      await refreshProfile()
    }
  }

  const toggleHabit = (id: string) => {
    if (selectedHabits.includes(id)) {
      setSelectedHabits(selectedHabits.filter(h => h !== id))
    } else {
      setSelectedHabits([...selectedHabits, id])
    }
  }

  const handleSeedHabits = async () => {
    if (selectedHabits.length === 0 || categories.length === 0) return
    setIsSeeding(true)

    let addedCount = 0
    for (const habitId of selectedHabits) {
      const preset = HABIT_PRESETS.find(p => p.id === habitId)
      if (!preset) continue

      const catObj = categories.find(c => c.name.toLowerCase() === preset.category.toLowerCase())
      if (!catObj) continue

      for (const kw of preset.keywords) {
        const { error } = await supabase
          .from("merchant_rules")
          .insert({ keyword: kw, category_id: catObj.id })
        
        if (!error) addedCount++
      }
    }

    setIsSeeding(false)
    toast.success(`Successfully registered ${addedCount} habit rules!`)
    loadRulesAndCategories()
    refreshData()
  }

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newRuleKw || !newRuleCat) return

    const trimmedKw = newRuleKw.trim()
    const catId = parseInt(newRuleCat)
    const tempId = Date.now()

    const tempRule = { id: tempId, keyword: trimmedKw, category_id: catId }
    const previousRules = [...existingRules]

    setExistingRules(prev => [...prev, tempRule])
    setNewRuleKw("")
    setNewRuleCat("")
    toast.success(`Rule registered: "${trimmedKw}"`)

    const { data, error } = await supabase
      .from("merchant_rules")
      .insert({ keyword: trimmedKw, category_id: catId })
      .select()

    if (error) {
      setExistingRules(previousRules)
      toast.error("Failed to add custom rule")
      return
    }

    if (data && data[0]) {
      setExistingRules(prev => prev.map(r => r.id === tempId ? data[0] : r))
    } else {
      loadRulesAndCategories()
    }
  }

  const handleDeleteRule = async (id: number) => {
    if (!window.confirm("Delete this categorization rule?")) return

    const previousRules = [...existingRules]
    setExistingRules(existingRules.filter(r => r.id !== id))
    toast.success("Rule removed")

    const { error } = await supabase.from("merchant_rules").delete().eq("id", id)
    if (error) {
      setExistingRules(previousRules)
      toast.error("Failed to delete rule")
    }
  }

  const handlePingGemini = async () => {
    setIsPingingAI(true)
    const startTime = Date.now()
    try {
      const res = await fetch("/api/categorize", {
        method: "POST",
        headers: getAIHeaders(aiProviderInput, customKeyInput),
        body: JSON.stringify({ expenses: [{ merchant: "UBER EATS LISBOA" }], categories: categories || [] })
      })
      const latency = Date.now() - startTime
      if (res.ok || res.status === 400 || res.status === 200) {
        toast.success(`AI Bridge Online (Latency: ${latency}ms)`)
      } else {
        toast.error(`Bridge error (Status: ${res.status}) - check API key`)
      }
    } catch (e) {
      toast.error("Failed to ping AI Bridge")
    } finally {
      setIsPingingAI(false)
    }
  }

  const handleExportDiagnostics = () => {
    const diagnosticData = {
      system: "Veril v4.0",
      timestamp: new Date().toISOString(),
      user: {
        id: user?.id,
        email: user?.email,
        username: profile?.username,
        role: profile?.role || "super_user"
      },
      settings: {
        paycheck_keyword: profile?.paycheck_keyword,
        cycleMode,
        privacyMode: isPrivacyMode,
        theme,
        rulesCount: existingRules.length,
        categoriesCount: categories.length
      }
    }
    const blob = new Blob([JSON.stringify(diagnosticData, null, 2)], { type: "application/json" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `veril_diagnostics_${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    toast.success("Diagnostics exported")
  }

  const [isExporting, setIsExporting] = useState(false)
  const [isRestoring, setIsRestoring] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const handleExport = async (format: "json" | "csv", type: "vault" | "transactions" | "portfolio" = "vault") => {
    setIsExporting(true)
    const toastId = toast.loading(`Generating ${format.toUpperCase()} export...`)
    try {
      const res = await fetch(`/api/user/export?format=${format}&type=${type}`)
      if (!res.ok) throw new Error("Export failed")
      
      const blob = await res.blob()
      const url = window.URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = type === "transactions" 
        ? `leger_transactions_${new Date().toISOString().split("T")[0]}.csv`
        : type === "portfolio"
        ? `leger_portfolio_${new Date().toISOString().split("T")[0]}.csv`
        : `veril_vault_backup_${new Date().toISOString().split("T")[0]}.json`
      document.body.appendChild(a)
      a.click()
      window.URL.revokeObjectURL(url)
      document.body.removeChild(a)
      toast.dismiss(toastId)
      toast.success(`${type === "vault" ? "Full vault backup" : type.toUpperCase()} downloaded successfully!`)
    } catch (e: any) {
      toast.dismiss(toastId)
      toast.error(e.message || "Failed to download export.")
    } finally {
      setIsExporting(false)
    }
  }

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (!file.name.endsWith(".json")) {
      toast.error("Invalid file type. Please upload a .json vault backup.")
      return
    }

    const confirmRestore = window.confirm(
      `Restore from "${file.name}"?\n\nThis will safely merge transactions, categories, budgets, and portfolio assets into your account with automatic deduplication.`
    )
    if (!confirmRestore) {
      if (fileInputRef.current) fileInputRef.current.value = ""
      return
    }

    setIsRestoring(true)
    const toastId = toast.loading("Restoring vault backup...")
    try {
      const fileText = await file.text()
      const payload = JSON.parse(fileText)

      const res = await fetch("/api/user/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      })
      const data = await res.json()

      if (data.success) {
        toast.dismiss(toastId)
        toast.success(data.message || "Vault successfully restored!")
        await refreshData()
        await refreshProfile()
        loadRulesAndCategories()
      } else {
        toast.dismiss(toastId)
        toast.error(data.error || "Restore failed.")
      }
    } catch (e: any) {
      toast.dismiss(toastId)
      toast.error(e.message || "Failed to parse or restore backup file.")
    } finally {
      setIsRestoring(false)
      if (fileInputRef.current) fileInputRef.current.value = ""
    }
  }

  const filteredRules = existingRules.filter(r => {
    if (!ruleSearchQuery.trim()) return true
    const q = ruleSearchQuery.toLowerCase()
    const cat = categories.find(c => c.id === r.category_id)
    return r.keyword.toLowerCase().includes(q) || cat?.name.toLowerCase().includes(q)
  })

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[100005] overflow-hidden pointer-events-none">
          {/* Backdrop Overlay */}
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => handleOpenChange(false)}
            className="absolute inset-0 bg-black/70 backdrop-blur-sm pointer-events-auto"
          />

          {/* Draggable Settings Sheet Drawer */}
          <motion.div
            drag="y"
            dragListener={false}
            dragControls={sheetDragControls}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={(event, info) => {
              if (info.offset.y > 80 || info.velocity.y > 250) {
                handleOpenChange(false)
              }
            }}
            initial={{ y: "100%", opacity: 0.95 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: "100%", opacity: 0 }}
            transition={{ type: "spring", damping: 28, stiffness: 320 }}
            className="absolute pointer-events-auto bottom-0 left-0 right-0 sm:bottom-6 sm:left-auto sm:right-6 w-full sm:w-[620px] md:w-[720px] lg:w-[840px] h-[88vh] sm:h-[680px] max-h-[92vh] border-t border-x sm:border border-border dark:border-white/[0.12] bg-popover/98 dark:bg-[#101015]/98 backdrop-blur-xl shadow-[0_-16px_48px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.08)] flex flex-col overflow-hidden rounded-t-2xl sm:rounded-2xl font-sans text-xs z-[100006] pb-[env(safe-area-inset-bottom)]"
          >
            {/* Drag Handle Bar */}
            <div 
              className="w-full flex justify-center pt-2.5 pb-2 cursor-grab active:cursor-grabbing select-none shrink-0 touch-none"
              onPointerDown={(e) => sheetDragControls.start(e)}
            >
              <div className="w-12 h-1 rounded-full bg-foreground/20 dark:bg-white/[0.22]" />
            </div>

            {/* Sheet Header */}
            <div 
              className="px-4 sm:px-6 pb-3 pt-1 border-b border-border dark:border-white/[0.08] shrink-0 space-y-3 relative cursor-grab active:cursor-grabbing select-none touch-none"
              onPointerDown={(e) => {
                if (!(e.target as HTMLElement).closest('button, input, select, a')) {
                  sheetDragControls.start(e)
                }
              }}
            >
              <button 
                type="button"
                onClick={() => handleOpenChange(false)}
                className="absolute top-0.5 right-4 h-9 w-9 rounded-full bg-foreground/[0.05] dark:bg-white/[0.05] hover:bg-white/[0.1] border border-border dark:border-white/[0.08] text-muted-foreground hover:text-foreground flex items-center justify-center transition-colors cursor-pointer"
                title="Close settings"
              >
                <X className="h-4 w-4" />
              </button>
              <div className="flex items-center justify-between gap-3 pr-12">
                <h3 className="text-base sm:text-lg font-bold tracking-tight flex items-center gap-2 truncate text-foreground">
                  <Sliders className="h-4 w-4 text-foreground shrink-0" />
                  <span>Settings</span>
                </h3>
              </div>

              {/* Always-Accessible Account & Quick Sign-Out Bar */}
              <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-foreground/[0.03] dark:bg-white/[0.03] border border-border dark:border-white/[0.08]">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <p className="text-xs font-semibold text-foreground truncate">
                      {profile?.full_name || user?.email?.split("@")[0] || "Account"}
                    </p>
                    {isPro && (
                      <span className="px-1.5 py-0.5 rounded-[5px] text-[9px] font-mono font-bold uppercase tracking-wider text-emerald-500 bg-emerald-500/10 border border-emerald-500/30 shrink-0 leading-none">
                        PRO
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-muted-foreground truncate">
                    {user?.email || ""}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => signOut()}
                  className="h-8 px-3 rounded-lg bg-destructive/10 hover:bg-destructive text-destructive hover:text-white border border-destructive/25 text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>

            {/* Modal Tabs & Body */}
            <div className="flex-1 flex flex-col min-h-0 px-4 pt-3 pb-4 sm:px-6 sm:pt-4 sm:pb-5 overflow-hidden">
          <Tabs value={activeTab} onValueChange={(val) => startTabTransition(() => setActiveTab(val))} className="w-full flex-1 flex flex-col min-h-0 space-y-4 overflow-hidden">
            <TabsList className="surface-well border border-border dark:border-white/[0.08] rounded-xl p-1 !h-auto w-full flex items-center justify-between gap-0.5 shrink-0">
              <TabsTrigger value="preferences" className="flex-1 rounded-lg h-8 px-1.5 text-[11px] font-sans font-medium flex items-center justify-center data-active:bg-foreground data-active:text-background dark:data-active:bg-foreground dark:data-active:text-background">
                General
              </TabsTrigger>
              <TabsTrigger value="ai" className="flex-1 rounded-lg h-8 px-1.5 text-[11px] font-sans font-medium flex items-center justify-center gap-1 data-active:bg-foreground data-active:text-background dark:data-active:bg-foreground dark:data-active:text-background">
                <span>AI</span>
              </TabsTrigger>
              <TabsTrigger value="habits" className="flex-1 rounded-lg h-8 px-1.5 text-[11px] font-sans font-medium flex items-center justify-center data-active:bg-foreground data-active:text-background dark:data-active:bg-foreground dark:data-active:text-background">
                Rules
              </TabsTrigger>
              <TabsTrigger value="phone" className="flex-1 rounded-lg h-8 px-1.5 text-[11px] font-sans font-medium flex items-center justify-center data-active:bg-foreground data-active:text-background dark:data-active:bg-foreground dark:data-active:text-background">
                Sync
              </TabsTrigger>
              <TabsTrigger value="pro" className="flex-1 rounded-lg h-8 px-1.5 text-[11px] font-sans font-medium flex items-center justify-center data-active:bg-foreground data-active:text-background dark:data-active:bg-foreground dark:data-active:text-background">
                Plan
              </TabsTrigger>
              <TabsTrigger value="account" className="flex-1 rounded-lg h-8 px-1.5 text-[11px] font-sans font-medium flex items-center justify-center data-active:bg-foreground data-active:text-background dark:data-active:bg-foreground dark:data-active:text-background">
                Account
              </TabsTrigger>
              {isSuperUser && (
                <TabsTrigger value="devtools" className="flex-1 rounded-lg h-8 px-1.5 text-[11px] font-sans font-medium flex items-center justify-center data-active:bg-foreground data-active:text-background dark:data-active:bg-foreground dark:data-active:text-background">
                  Dev
                </TabsTrigger>
              )}
            </TabsList>

            {/* TAB 1: GENERAL PREFERENCES */}
            <TabsContent value="preferences" className="space-y-4 flex-1 overflow-y-auto min-h-0">
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setPrivacyMode(!isPrivacyMode)}
                  className={cn(
                    "px-3 py-2.5 border rounded-xl cursor-pointer transition-all flex items-center justify-between gap-2 select-none text-left",
                    isPrivacyMode ? "bg-foreground/[0.06] dark:bg-white/[0.06] border-foreground/70 ring-1 ring-foreground/50" : "surface-instrument hover:bg-foreground/[0.04] dark:hover:bg-white/[0.04]"
                  )}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {isPrivacyMode ? <Shield className="h-4 w-4 text-foreground shrink-0" /> : <ShieldOff className="h-4 w-4 text-muted-foreground shrink-0" />}
                    <div className="flex flex-col justify-center min-w-0">
                      <span className="font-sans font-semibold text-xs text-foreground leading-tight truncate">Privacy</span>
                      <span className="font-sans text-[10px] text-muted-foreground leading-tight truncate">Hide amounts</span>
                    </div>
                  </div>
                  <span className={cn("inline-flex items-center justify-center h-6 px-2 rounded-md text-[10px] font-mono font-bold border shrink-0 leading-none", isPrivacyMode ? "bg-foreground text-background border-foreground" : "bg-foreground/[0.05] dark:bg-white/[0.05] text-muted-foreground border-border dark:border-white/[0.1]")}>
                    {isPrivacyMode ? "ON" : "OFF"}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
                  className="px-3 py-2.5 surface-instrument rounded-xl hover:bg-foreground/[0.04] dark:hover:bg-white/[0.04] cursor-pointer transition-all flex items-center justify-between gap-2 select-none text-left"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {theme === "dark" ? <Moon className="h-4 w-4 text-foreground shrink-0" /> : <Sun className="h-4 w-4 text-amber-500 shrink-0" />}
                    <div className="flex flex-col justify-center min-w-0">
                      <span className="font-sans font-semibold text-xs text-foreground leading-tight truncate">Theme</span>
                      <span className="font-sans text-[10px] text-muted-foreground leading-tight capitalize truncate">{theme === "dark" ? "Dark" : "Light"}</span>
                    </div>
                  </div>
                  <span className="inline-flex items-center justify-center h-6 px-2 rounded-md text-[10px] font-mono font-bold bg-foreground/[0.06] dark:bg-white/[0.06] text-foreground border border-border dark:border-white/[0.1] shrink-0 leading-none">
                    {theme === "dark" ? "DARK" : "LIGHT"}
                  </span>
                </button>
              </div>

              <form onSubmit={handleSaveSettings} className="space-y-4 border-t border-border/60 dark:border-white/[0.08] pt-4">
                <div className="space-y-2">
                  <Label className="text-xs font-sans font-semibold text-foreground">
                    Paycheck Schedule
                  </Label>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { id: "monthly", title: "Monthly", subtitle: "Once a month (e.g. 25th)", isCalendar: false },
                      { id: "biweekly", title: "Bi-Weekly", subtitle: "Every 2 weeks", isCalendar: false },
                      { id: "weekly", title: "Weekly", subtitle: "Every 7 days", isCalendar: false },
                      { id: "calendar", title: "Calendar Month", subtitle: "1st to end of month", isCalendar: true }
                    ].map((cadence) => {
                      const isLocked = !isPro && !cadence.isCalendar
                      const isSelected = cadence.id === "calendar"
                        ? cycleMode === "monthly" || paycheckFrequencyInput === "calendar"
                        : cycleMode === "keyword" && paycheckFrequencyInput === cadence.id

                      return (
                        <button
                          type="button"
                          key={cadence.id}
                          onClick={() => {
                            if (isLocked) {
                              setSubscriptionOnly(true)
                              setActiveTab("pro")
                              return
                            }
                            if (cadence.isCalendar) {
                              setCycleMode("monthly")
                              setPaycheckFrequencyInput("calendar")
                            } else {
                              setCycleMode("keyword")
                              setPaycheckFrequencyInput(cadence.id as any)
                            }
                          }}
                          className={cn(
                            "p-3 border cursor-pointer transition-all space-y-0.5 rounded-xl flex flex-col justify-center text-left select-none relative",
                            isLocked
                              ? "bg-foreground/[0.015] dark:bg-white/[0.015] border-border dark:border-white/[0.06] opacity-60 hover:opacity-100"
                              : isSelected
                                ? "bg-foreground/[0.07] dark:bg-white/[0.07] border-foreground/80 ring-1 ring-foreground/60"
                                : "bg-foreground/[0.02] dark:bg-white/[0.02] border-border dark:border-white/[0.08] hover:bg-foreground/[0.05] dark:hover:bg-white/[0.05]"
                          )}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-sans font-semibold text-xs text-foreground">{cadence.title}</span>
                            {isLocked ? (
                              <Lock className="h-3.5 w-3.5 text-muted-foreground/70 shrink-0" />
                            ) : isSelected ? (
                              <Check className="h-3.5 w-3.5 text-emerald-500 stroke-[3] shrink-0" />
                            ) : null}
                          </div>
                          <p className="text-[11px] text-muted-foreground font-sans leading-snug">
                            {cadence.subtitle}
                          </p>
                        </button>
                      )
                    })}
                  </div>
                </div>

                {paycheckFrequencyInput !== "calendar" && cycleMode !== "monthly" && (
                  <div className="space-y-1.5 surface-instrument p-3.5 rounded-xl">
                    <Label htmlFor="modalPaycheckKw" className="text-xs font-sans font-semibold text-foreground">
                      Employer / Paycheck Keyword
                    </Label>
                    <Input
                      id="modalPaycheckKw"
                      placeholder="e.g. SALARY, PAYCHECK, DIRECT DEPOSIT"
                      value={keywordInput}
                      onChange={(e) => setKeywordInput(e.target.value)}
                      className="rounded-lg font-sans text-xs uppercase bg-background/80 border-border dark:border-white/[0.1] h-10 font-medium"
                    />
                    <span className="text-[11px] text-muted-foreground block font-sans">
                      Deposits with this keyword will trigger your {paycheckFrequencyInput} payroll cycle.
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="modalCurrency" className="text-xs font-sans font-medium text-muted-foreground">
                      Currency
                    </Label>
                    <Select
                      value={currencyInput}
                      onValueChange={(val) => {
                        if (val) setCurrencyInput(String(val))
                      }}
                    >
                      <SelectTrigger
                        id="modalCurrency"
                        className="w-full h-10 px-3 rounded-lg bg-background/80 border border-border dark:border-white/[0.1] font-sans text-xs font-medium text-foreground"
                      >
                        <SelectValue>
                          {SUPPORTED_CURRENCIES[currencyInput]?.name || currencyInput}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {Object.entries(SUPPORTED_CURRENCIES).map(([code, info]: [string, { symbol: string; name: string }]) => (
                          <SelectItem key={code} value={code} className="text-xs font-sans">
                            {info.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="modalLanguage" className="text-xs font-sans font-medium text-muted-foreground">
                      Language
                    </Label>
                    <Select
                      value={languageInput}
                      onValueChange={(val) => {
                        if (val) setLanguageInput(String(val))
                      }}
                    >
                      <SelectTrigger
                        id="modalLanguage"
                        className="w-full h-10 px-3 rounded-lg bg-background/80 border border-border dark:border-white/[0.1] font-sans text-xs font-medium text-foreground"
                      >
                        <SelectValue>
                          {SUPPORTED_LANGUAGES[languageInput]?.name ||
                            Object.entries(SUPPORTED_LANGUAGES).find(([k]) => k.startsWith(languageInput))?.[1]?.name ||
                            languageInput}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {Object.entries(SUPPORTED_LANGUAGES).map(([code, info]: [string, { name: string }]) => (
                          <SelectItem key={code} value={code} className="text-xs font-sans">
                            {info.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="modalIncome" className="text-xs font-sans font-medium text-muted-foreground">
                      Monthly Income ({currencySymbol})
                    </Label>
                    <Input
                      id="modalIncome"
                      type="number"
                      value={targetIncomeInput}
                      onChange={(e) => setTargetIncomeInput(e.target.value)}
                      placeholder="2500"
                      className="rounded-lg font-mono num-tabular text-xs h-10 bg-background/80 border-border dark:border-white/[0.1] text-emerald-500 font-semibold"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="modalSpend" className="text-xs font-sans font-medium text-muted-foreground">
                      Spending Limit ({currencySymbol})
                    </Label>
                    <Input
                      id="modalSpend"
                      type="number"
                      value={targetSpendInput}
                      onChange={(e) => setTargetSpendInput(e.target.value)}
                      placeholder="1500"
                      className="rounded-lg font-mono num-tabular text-xs h-10 bg-background/80 border-border dark:border-white/[0.1] font-semibold"
                    />
                  </div>
                </div>

                <AdvancedSection hint="Chart style">
                  <div className="space-y-2">
                    <Label className="text-xs font-sans font-semibold text-foreground">
                      Chart Style
                    </Label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {[
                        { id: "stepAfter", title: "Stepped", subtitle: "Sharp steps", path: "M2 15 H11 V9 H21 V12 H30 V4 H38" },
                        { id: "natural", title: "Smooth", subtitle: "Fluid curve", path: "M2 15 C8 15, 10 5, 18 9 C24 12, 28 3, 38 4" },
                        { id: "monotone", title: "Balanced", subtitle: "Gentle curve", path: "M2 15 C10 14, 13 9, 20 10 C27 11, 31 6, 38 4" },
                        { id: "linear", title: "Straight", subtitle: "Direct lines", path: "M2 15 L12 8 L23 12 L38 4" },
                      ].map((mode) => {
                        const isSelected = chartCurve === mode.id
                        return (
                          <button
                            type="button"
                            key={mode.id}
                            onClick={() => {
                              setChartCurve(mode.id as any)
                              toast.success(`Chart style set to ${mode.title}`)
                            }}
                            className={cn(
                              "p-3 border cursor-pointer transition-all space-y-2 rounded-xl flex flex-col justify-between text-left select-none",
                              isSelected
                                ? "bg-foreground/[0.07] dark:bg-white/[0.07] border-foreground/80 ring-1 ring-foreground/60"
                                : "bg-foreground/[0.02] dark:bg-white/[0.02] border-border dark:border-white/[0.08] hover:bg-foreground/[0.05] dark:hover:bg-white/[0.05]"
                            )}
                          >
                            <div className="flex items-center justify-between gap-2 w-full">
                              <svg viewBox="0 0 40 18" className="w-10 h-4 shrink-0 overflow-visible" fill="none">
                                <path
                                  d={mode.path}
                                  stroke="currentColor"
                                  strokeWidth="1.8"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  className={isSelected ? "text-emerald-500" : "text-muted-foreground"}
                                />
                              </svg>
                              {isSelected && <Check className="h-3.5 w-3.5 text-emerald-500 stroke-[3] shrink-0" />}
                            </div>
                            <div className="space-y-0.5">
                              <span className="font-sans font-semibold text-xs text-foreground block leading-tight">{mode.title}</span>
                              <p className="text-[11px] text-muted-foreground font-sans leading-tight">
                                {mode.subtitle}
                              </p>
                            </div>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                </AdvancedSection>

                <Button
                  type="submit"
                  disabled={isSaving}
                  className="w-full h-11 rounded-xl bg-foreground text-background hover:bg-foreground/90 font-semibold text-xs cursor-pointer"
                >
                  {isSaving ? "Saving..." : "Save Changes"}
                </Button>
              </form>
            </TabsContent>

            {/* TAB 2: AI ENGINE CONFIG */}
            <TabsContent value="ai" className="space-y-4 flex-1 overflow-y-auto min-h-0">
              <form onSubmit={handleSaveSettings} className="space-y-4">
                {/* 1. Primary: How Veril AI Talks & Forecasts */}
                <div className="p-4 surface-instrument rounded-xl space-y-4">
                  <div className="border-b border-border dark:border-white/[0.08] pb-2.5">
                    <span className="text-sm font-semibold text-foreground block">
                      Reply Style & Forecast Sensitivity
                    </span>
                    <span className="text-xs text-muted-foreground block mt-0.5 leading-snug">
                      Choose how detailed Veril AI replies are and how fast your forecast adapts to recent spending.
                    </span>
                    <p className="text-[11px] text-muted-foreground/80 mt-2 flex items-center gap-1.5">
                      <Shield className="h-3 w-3 text-emerald-500 shrink-0" />
                      <span>
                        AI only runs when you ask or parse a file — your data is never used to train models.{" "}
                        <a href="/privacy" target="_blank" rel="noreferrer" className="underline hover:text-foreground">
                          Privacy Policy
                        </a>
                      </span>
                    </p>
                  </div>

                  {isLoading ? (
                    <div className="p-4 surface-well rounded-xl space-y-3">
                      <Skeleton className="h-4 w-44 rounded-md" />
                      <Skeleton className="h-8 w-full rounded-lg" />
                    </div>
                  ) : !isPro ? (
                    <ProLockOverlay 
                      compact
                      title="AI Customization (PRO)"
                      description="Customize Veril AI reply length and forecast sensitivity with Veril PRO."
                    />
                  ) : (
                    <div className="space-y-4">
                      {/* Reply Length */}
                      <div className="space-y-1.5">
                        <Label htmlFor="modalYapLevel" className="text-xs font-medium text-muted-foreground">
                          Reply Length
                        </Label>
                        <Select
                          value={aiYapLevelInput}
                          onValueChange={(val) => {
                            if (val) setAiYapLevelInput(val as any)
                          }}
                        >
                          <SelectTrigger
                            id="modalYapLevel"
                            className="w-full h-10 px-3 rounded-lg bg-background/80 border border-border dark:border-white/[0.1] text-xs font-sans font-medium text-foreground"
                          >
                            <SelectValue>
                              {aiYapLevelInput === "concise"
                                ? "Short & Direct"
                                : aiYapLevelInput === "verbose"
                                  ? "Detailed & Analytical"
                                  : "Balanced"}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="concise" className="text-xs font-sans">Short & Direct</SelectItem>
                            <SelectItem value="standard" className="text-xs font-sans">Balanced</SelectItem>
                            <SelectItem value="verbose" className="text-xs font-sans">Detailed & Analytical</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      {/* Forecast Sensitivity */}
                      <div className="space-y-2.5 pt-3 border-t border-border dark:border-white/[0.08]">
                        <div className="flex items-center justify-between">
                          <Label className="text-xs font-medium text-muted-foreground">
                            Forecast Sensitivity
                          </Label>
                          <span className="text-xs font-mono font-semibold text-emerald-500">
                            {halfLifeDaysInput} days
                          </span>
                        </div>

                        <div className="grid grid-cols-3 gap-2">
                          {[
                            { days: 7, label: "Fast (7d)" },
                            { days: 15, label: "Balanced (15d)" },
                            { days: 30, label: "Steady (30d)" }
                          ].map((preset) => (
                            <button
                              key={preset.days}
                              type="button"
                              onClick={() => setHalfLifeDaysInput(preset.days)}
                              className={cn(
                                "h-9 px-2 rounded-lg text-xs font-medium border text-center transition-all cursor-pointer",
                                halfLifeDaysInput === preset.days
                                  ? "bg-foreground text-background border-foreground font-semibold"
                                  : "bg-foreground/[0.03] dark:bg-white/[0.03] text-muted-foreground border-border dark:border-white/[0.08] hover:text-foreground"
                              )}
                            >
                              {preset.label}
                            </button>
                          ))}
                        </div>

                        <p className="text-[11px] text-muted-foreground leading-snug">
                          Your forecast mainly follows your last {halfLifeDaysInput} days of spending. Lower = reacts faster; higher = smoother average.
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                {/* 2. Collapsible Advanced: Custom Days, AI Provider & Custom API Key */}
                <AdvancedSection hint="Custom days, provider & API key">
                  {isPro && (
                    <div className="p-3.5 surface-instrument rounded-xl space-y-2">
                      <div className="flex items-center justify-between">
                        <Label className="text-xs font-medium text-muted-foreground">
                          Custom Forecast Window (1–90 days)
                        </Label>
                        <span className="text-xs font-mono font-semibold text-emerald-500">
                          {halfLifeDaysInput}d
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setHalfLifeDaysInput(prev => Math.max(1, prev - 1))}
                          className="h-9 w-10 rounded-lg bg-foreground/[0.06] dark:bg-white/[0.06] hover:bg-white/[0.1] border border-border dark:border-white/[0.1] flex items-center justify-center text-foreground font-bold text-sm active:scale-95 transition-transform cursor-pointer"
                          aria-label="Decrease days"
                        >
                          -
                        </button>
                        <div className="relative flex-1">
                          <input
                            type="number"
                            min="1"
                            max="90"
                            value={halfLifeDaysInput}
                            onChange={(e) => {
                              const val = parseInt(e.target.value)
                              if (!isNaN(val)) setHalfLifeDaysInput(Math.min(90, Math.max(1, val)))
                            }}
                            className="w-full h-9 rounded-lg bg-background/80 border border-border dark:border-white/[0.1] text-center font-mono font-semibold text-xs text-foreground px-2 focus:border-foreground outline-none"
                          />
                          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground pointer-events-none">
                            days
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setHalfLifeDaysInput(prev => Math.min(90, prev + 1))}
                          className="h-9 w-10 rounded-lg bg-foreground/[0.06] dark:bg-white/[0.06] hover:bg-white/[0.1] border border-border dark:border-white/[0.1] flex items-center justify-center text-foreground font-bold text-sm active:scale-95 transition-transform cursor-pointer"
                          aria-label="Increase days"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="p-3.5 surface-instrument rounded-xl space-y-3">
                    <div>
                      <span className="text-xs font-semibold text-foreground block">
                        AI Provider & Custom Key (BYOK)
                      </span>
                      <span className="text-[11px] text-muted-foreground block mt-0.5 leading-snug">
                        Optional. Leave on default unless you want to connect your own API key or local Ollama server.
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <Label htmlFor="modalAiProvider" className="text-xs font-medium text-muted-foreground">
                          AI Provider
                        </Label>
                        <Select
                          value={aiProviderInput}
                          onValueChange={(val) => {
                            if (val) setAiProviderInput(String(val))
                          }}
                        >
                          <SelectTrigger
                            id="modalAiProvider"
                            className="w-full h-10 px-3 rounded-lg bg-background/80 border border-border dark:border-white/[0.1] text-xs font-sans font-medium text-foreground"
                          >
                            <SelectValue>
                              {aiProviderInput === "gemini"
                                ? "Google Gemini (Default)"
                                : aiProviderInput === "openai"
                                  ? "OpenAI (GPT-4o-mini)"
                                  : aiProviderInput === "groq"
                                    ? "Groq (Llama 3.3 Fast)"
                                    : "Ollama (Local / Self-hosted)"}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="gemini" className="text-xs font-sans">Google Gemini (Default)</SelectItem>
                            <SelectItem value="openai" className="text-xs font-sans">OpenAI (GPT-4o-mini)</SelectItem>
                            <SelectItem value="groq" className="text-xs font-sans">Groq (Llama 3.3 Fast)</SelectItem>
                            <SelectItem value="ollama" className="text-xs font-sans">Ollama (Local / Self-hosted)</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="modalCustomKey" className="text-xs font-medium text-muted-foreground flex justify-between">
                          <span>Custom API Key</span>
                          {customKeyInput && <span className="text-emerald-500 font-medium">Active</span>}
                        </Label>
                        <Input
                          id="modalCustomKey"
                          type="password"
                          value={customKeyInput}
                          onChange={(e) => setCustomKeyInput(e.target.value)}
                          placeholder={aiProviderInput === "ollama" ? "http://localhost:11434" : "Optional API key"}
                          className="rounded-lg font-mono text-xs h-10 bg-background/80 border-border dark:border-white/[0.1]"
                        />
                      </div>
                    </div>
                  </div>
                </AdvancedSection>

                <Button
                  type="submit"
                  disabled={isSaving}
                  className="w-full h-11 rounded-xl bg-foreground text-background hover:bg-foreground/90 font-semibold text-xs cursor-pointer"
                >
                  {isSaving ? "Saving..." : "Save AI Settings"}
                </Button>
              </form>
            </TabsContent>

            {/* TAB 3: HABITS & MERCHANT RULES */}
            <TabsContent value="habits" className="space-y-4 flex-1 overflow-y-auto pr-1 min-h-0">
              <div className="p-4 surface-instrument rounded-[10px] space-y-4">
                <div className="space-y-2">
                  <span className="text-[10px] font-mono uppercase font-bold text-muted-foreground block">
                    1. Pre-built Spending Habit Clusters
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {HABIT_PRESETS.map((preset) => {
                      const isSelected = selectedHabits.includes(preset.id)
                      return (
                        <div
                          key={preset.id}
                          onClick={() => toggleHabit(preset.id)}
                          className={cn(
                            "p-3 border cursor-pointer transition-all flex flex-col justify-between space-y-1.5 rounded-[8px]",
                            isSelected ? "bg-foreground/[0.07] dark:bg-white/[0.07] border-foreground/80 ring-1 ring-foreground/60" : "bg-foreground/[0.02] dark:bg-white/[0.02] border-border dark:border-white/[0.08] hover:bg-foreground/[0.05] dark:hover:bg-white/[0.05] opacity-80"
                          )}
                        >
                          <div className="flex items-start justify-between gap-1">
                            <span className="font-bold uppercase tracking-wider text-[10px] font-mono text-foreground">{preset.name}</span>
                            <div className={cn("w-4 h-4 rounded-[4px] flex items-center justify-center border shrink-0", isSelected ? "bg-foreground text-background border-foreground" : "border-border dark:border-white/[0.15] bg-background/80")}>
                              {isSelected && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                            </div>
                          </div>
                          <p className="text-[9.5px] text-muted-foreground font-sans leading-tight">
                            {preset.desc}
                          </p>
                        </div>
                      )
                    })}
                  </div>

                  <div className="flex flex-col sm:flex-row items-center justify-between gap-2 p-3 surface-well rounded-[10px] border border-border dark:border-white/[0.08]">
                    <span className="text-[10px] font-mono uppercase text-muted-foreground">
                      Selected: <strong className="text-foreground">{selectedHabits.length}</strong> Habit Clusters
                    </span>
                    <Button
                      onClick={handleSeedHabits}
                      disabled={isSeeding || selectedHabits.length === 0}
                      className="w-full sm:w-auto h-9 px-4 rounded-[8px] bg-foreground text-background hover:bg-foreground/90 uppercase font-mono text-[9px] font-bold tracking-widest cursor-pointer"
                    >
                      <Plus className="h-3 w-3 mr-1" />
                      {isSeeding ? "Adding..." : `Add ${selectedHabits.length} Clusters`}
                    </Button>
                  </div>
                </div>

                <div className="border-t border-border dark:border-white/[0.08] pt-4 space-y-3">
                  <span className="text-[10px] font-mono uppercase font-bold text-muted-foreground block">
                    2. Register Custom Merchant Rule
                  </span>
                  <form onSubmit={handleAddRule} className="flex flex-col sm:flex-row gap-2">
                    <Input
                      placeholder="Merchant Keyword (e.g. UBER, APPLE)"
                      value={newRuleKw}
                      onChange={(e) => setNewRuleKw(e.target.value)}
                      className="rounded-[8px] text-base sm:text-xs h-10 bg-background/80 border-border dark:border-white/[0.1] uppercase font-mono w-full sm:flex-1"
                    />
                    <div className="w-full sm:w-48">
                      <Select value={newRuleCat || "none"} onValueChange={(val) => setNewRuleCat(val === "none" ? "" : (val || ""))}>
                        <SelectTrigger className="bg-background/80 border border-border dark:border-white/[0.1] rounded-[8px] px-3 text-xs font-mono h-10 w-full uppercase">
                          {newRuleCat ? (
                            (() => {
                              const cat = categories.find(c => c.id.toString() === newRuleCat)
                              if (!cat) return <span>SELECT CATEGORY...</span>
                              return (
                                <div className="flex items-center gap-2 overflow-hidden">
                                  <div className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: cat.color }} />
                                  <span className="truncate uppercase">{cat.name}</span>
                                </div>
                              )
                            })()
                          ) : (
                            <span className="text-muted-foreground">SELECT CATEGORY...</span>
                          )}
                        </SelectTrigger>
                        <SelectContent className="bg-popover dark:bg-[#121215] border border-border dark:border-white/[0.12] rounded-[10px] font-mono text-xs uppercase">
                          <SelectItem value="none">SELECT CATEGORY...</SelectItem>
                          {categories.map((c) => (
                            <SelectItem key={c.id} value={c.id.toString()}>
                              <div className="flex items-center gap-2">
                                <div className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: c.color }} />
                                <span>{c.name}</span>
                              </div>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <Button type="submit" className="rounded-[8px] uppercase font-mono text-[9px] font-bold h-10 px-4 w-full sm:w-auto bg-foreground text-background hover:bg-foreground/90 cursor-pointer">
                      <Plus className="h-3.5 w-3.5 mr-1" /> Add Rule
                    </Button>
                  </form>

                  {existingRules.length > 0 && (
                    <div className="pt-1 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[9px] uppercase font-bold text-muted-foreground">
                          Active Rules ({filteredRules.length} of {existingRules.length})
                        </span>
                        <div className="relative w-40">
                          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3 w-3 text-muted-foreground" />
                          <Input
                            placeholder="Filter..."
                            value={ruleSearchQuery}
                            onChange={(e) => setRuleSearchQuery(e.target.value)}
                            className="pl-7 h-8 text-[10px] rounded-[8px] bg-background/80 border-border dark:border-white/[0.1]"
                          />
                        </div>
                      </div>

                      <div className="max-h-[220px] overflow-y-auto border border-border dark:border-white/[0.08] rounded-[10px] divide-y divide-border dark:divide-white/[0.06] bg-foreground/[0.015] dark:bg-white/[0.015]">
                        {filteredRules.map((rule) => {
                          const cat = categories.find(c => c.id === rule.category_id)
                          return (
                            <div key={rule.id} className="px-3 py-2 flex items-center justify-between text-xs hover:bg-foreground/[0.04] dark:hover:bg-white/[0.04] transition-colors">
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-foreground uppercase">{rule.keyword}</span>
                                <span className="text-[8.5px] text-muted-foreground px-2 py-0.5 rounded-[5px] bg-foreground/[0.05] dark:bg-white/[0.05] border border-border dark:border-white/[0.08] inline-flex items-center gap-1.5 font-mono uppercase">
                                  {cat && (
                                    <div className="h-1.5 w-1.5 rounded-full shrink-0" style={{ backgroundColor: cat.color }} />
                                  )}
                                  <span>{cat?.name || "Unclassified"}</span>
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleDeleteRule(rule.id)}
                                className="p-1.5 rounded-[6px] text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </TabsContent>

            {/* TAB 4: DEVICE NOTIFICATION & PUSH SYNC */}
            <TabsContent value="phone" className="space-y-4 flex-1 overflow-y-auto pr-1 min-h-0">
              <DeviceSyncManager 
                user={user} 
                isPro={isPro} 
                isLoading={isLoading}
                onUpgradeClick={() => {
                  setActiveTab("pro")
                }} 
              />
            </TabsContent>

            {/* TAB 5: PRO PLAN */}
            <TabsContent value="pro" className="space-y-4 flex-1 overflow-y-auto min-h-0">
              {/* PRO HERO CARD */}
              <div className="p-4 sm:p-5 bg-foreground/[0.03] dark:bg-white/[0.03] border border-emerald-500/40 rounded-xl space-y-4 relative overflow-hidden">
                <div className="flex items-start justify-between gap-3 border-b border-border dark:border-white/[0.08] pb-3.5">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <VerilAIAvatar size="xs" />
                      <h4 className="text-base font-bold tracking-tight text-foreground">Veril PRO</h4>
                      {isPro && (
                        <span className="inline-flex items-center h-5 px-2 rounded-full text-[10px] font-medium bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
                          {isPaidPro ? "Active" : "Free during promo"}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      One daily Safe Today number across all your accounts — no bank logins required.
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-xl font-bold font-mono num-tabular text-foreground">
                      {getProPrice(currencyInput).formatted}
                      <span className="text-xs text-muted-foreground font-sans font-normal">/mo</span>
                    </span>
                    <p className="text-[10px] text-muted-foreground">Cancel anytime</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {[
                    {
                      title: "Auto-Capture Purchases",
                      desc: "Log card & Apple Pay spending in real time — no bank logins.",
                    },
                    {
                      title: "Payday Balance Forecast",
                      desc: "Know your exact projected closing balance before payday.",
                    },
                    {
                      title: "Veril AI Operator",
                      desc: "Ask anything, auto-categorize, and edit budgets in 1 tap.",
                    },
                    {
                      title: "Custom Paycheck Cycles",
                      desc: "Track by monthly, bi-weekly, or weekly payday schedules.",
                    },
                  ].map((perk) => (
                    <div
                      key={perk.title}
                      className="flex items-start gap-2.5 p-3 rounded-xl bg-foreground/[0.02] dark:bg-white/[0.02] border border-border dark:border-white/[0.07]"
                    >
                      <Check className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                      <div className="space-y-0.5 min-w-0">
                        <p className="text-xs font-semibold text-foreground leading-tight">{perk.title}</p>
                        <p className="text-[11px] text-muted-foreground leading-snug">{perk.desc}</p>
                      </div>
                    </div>
                  ))}
                </div>

                {proEndsAt && (
                  <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
                    <span>Cancelled. PRO stays on until {formatDate(proEndsAt)}.</span>
                    <Button type="button" variant="outline" onClick={resumePro} className="h-8 rounded-lg text-xs cursor-pointer">
                      Keep PRO
                    </Button>
                  </div>
                )}

                {!isPaidPro && !hasSubscription && isPro ? (
                  <p className="text-xs text-muted-foreground text-center">
                    PRO is free for your account during the promo. You are not being charged.
                  </p>
                ) : isPaidPro || hasSubscription ? (
                  <Button 
                    type="button"
                    onClick={openStripeManageDrawer}
                    className="w-full rounded-xl text-xs font-semibold h-10 bg-foreground/[0.06] dark:bg-white/[0.06] border border-border dark:border-white/[0.12] text-foreground hover:bg-white/[0.1] transition-all cursor-pointer flex items-center justify-center gap-2"
                  >
                    <CreditCard className="h-4 w-4 text-emerald-500" />
                    Manage Billing & Invoices
                  </Button>
                ) : (
                  <Button 
                    type="button"
                    onClick={upgradeToPro}
                    className="w-full rounded-xl text-xs font-semibold h-11 bg-emerald-600 text-white hover:bg-emerald-500 transition-all cursor-pointer shadow-lg"
                  >
                    Start Veril PRO · {getProPrice(currencyInput).formatted}/mo
                  </Button>
                )}
              </div>

              {/* CORE FREE BASE PLAN */}
              <div className="p-4 rounded-xl bg-foreground/[0.02] dark:bg-white/[0.02] border border-border dark:border-white/[0.07] space-y-3 select-none">
                <div className="flex justify-between items-center">
                  <div>
                    <h5 className="font-semibold text-xs text-foreground">Veril Free</h5>
                    <p className="text-[11px] text-muted-foreground">Manual expense logging & calendar month tracking</p>
                  </div>
                  <span className="text-xs font-mono font-semibold text-muted-foreground">{currencySymbol}0/mo</span>
                </div>
                <Button 
                  type="button"
                  disabled={(!isPaidPro && !hasSubscription) || !!proEndsAt} 
                  variant="ghost" 
                  onClick={() => setIsCancelModalOpen(true)}
                  className="w-full rounded-[7px] font-mono text-[9px] uppercase h-8 text-muted-foreground/70 hover:text-destructive hover:bg-destructive/10 cursor-pointer"
                >
                  {!isPaidPro && !hasSubscription ? "Current Active Base Plan" : proEndsAt ? "Cancellation Scheduled" : "Cancel PRO Subscription"}
                </Button>
              </div>

              {/* HIGH-FRICTION RETENTION CANCEL MODAL */}
              <CancelProModal 
                isOpen={isCancelModalOpen} 
                onClose={() => setIsCancelModalOpen(false)} 
              />
            </TabsContent>

            {/* TAB 6: ACCOUNT & SECURITY */}
            <TabsContent value="account" className="space-y-4 flex-1 overflow-y-auto min-h-0">
              {/* BACKUP & EXPORT */}
              <div className="p-4 surface-instrument rounded-xl space-y-3">
                <div className="border-b border-border dark:border-white/[0.08] pb-2.5">
                  <span className="text-sm font-semibold text-foreground block">
                    Backup & Export
                  </span>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Download your data as JSON or CSV, or restore from a previous backup.
                  </p>
                </div>

                <div className="space-y-2 pt-0.5">
                  <Button
                    type="button"
                    onClick={() => handleExport("json", "vault")}
                    disabled={isExporting}
                    className="w-full rounded-lg h-10 text-xs font-semibold bg-foreground text-background hover:bg-foreground/90 transition-all cursor-pointer flex items-center justify-center gap-2"
                  >
                    <Download className="h-3.5 w-3.5" /> Download Full Backup (.JSON)
                  </Button>

                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      type="button"
                      onClick={() => handleExport("csv", "transactions")}
                      disabled={isExporting}
                      variant="outline"
                      className="rounded-lg h-9 text-xs font-medium bg-foreground/[0.03] dark:bg-white/[0.03] hover:bg-foreground/[0.07] dark:hover:bg-white/[0.07] border-border dark:border-white/[0.1] text-foreground cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      <FileSpreadsheet className="h-3.5 w-3.5 text-muted-foreground" /> Ledger CSV
                    </Button>
                    <Button
                      type="button"
                      onClick={() => handleExport("csv", "portfolio")}
                      disabled={isExporting}
                      variant="outline"
                      className="rounded-lg h-9 text-xs font-medium bg-foreground/[0.03] dark:bg-white/[0.03] hover:bg-foreground/[0.07] dark:hover:bg-white/[0.07] border-border dark:border-white/[0.1] text-foreground cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      <FileSpreadsheet className="h-3.5 w-3.5 text-muted-foreground" /> Portfolio CSV
                    </Button>
                  </div>
                </div>
              </div>

              {/* SUPPORT & FEEDBACK */}
              <div className="p-4 surface-instrument rounded-xl space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="text-sm font-semibold text-foreground block">
                      Support & Feedback
                    </span>
                    <span className="text-xs text-muted-foreground block mt-0.5">
                      Report a bug or track your open requests.
                    </span>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={loadUserTickets}
                    disabled={isLoadingUserTickets}
                    className="h-8 px-2 rounded-lg text-xs text-muted-foreground hover:text-foreground cursor-pointer shrink-0"
                  >
                    <RefreshCw className={cn("h-3.5 w-3.5", isLoadingUserTickets && "animate-spin")} />
                  </Button>
                </div>

                <Button
                  type="button"
                  onClick={() => {
                    handleOpenChange(false)
                    openFeedbackDrawer("general")
                  }}
                  variant="outline"
                  className="w-full rounded-lg h-10 text-xs font-medium bg-foreground/[0.03] dark:bg-white/[0.03] hover:bg-foreground hover:text-background border-border dark:border-white/[0.1] cursor-pointer flex items-center justify-center gap-2"
                >
                  <MessageSquare className="h-3.5 w-3.5" /> Send Feedback or Report Bug
                </Button>

                {isLoadingUserTickets ? (
                  <div className="py-3 text-center text-xs text-muted-foreground flex items-center justify-center gap-2">
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" /> Loading tickets...
                  </div>
                ) : userTickets.length === 0 ? (
                  <p className="text-xs text-muted-foreground text-center py-1">
                    No open tickets yet.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-56 overflow-y-auto">
                    {userTickets.map((ticket) => {
                      const isResolved = ticket.status === "resolved"
                      const isInProgress = ticket.status === "in_progress"
                      return (
                        <div key={ticket.id} className="p-3 rounded-lg border border-border dark:border-white/[0.08] bg-foreground/[0.02] dark:bg-white/[0.02] space-y-1.5 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-medium text-muted-foreground capitalize">
                              {ticket.category || "General"}
                            </span>
                            <span className={cn(
                              "px-2 py-0.5 rounded-full text-[10px] font-medium border flex items-center gap-1",
                              isResolved && "bg-emerald-500/10 text-emerald-500 border-emerald-500/30",
                              isInProgress && "bg-blue-500/10 text-blue-500 border-blue-500/30",
                              !isResolved && !isInProgress && "bg-amber-500/10 text-amber-500 border-amber-500/30"
                            )}>
                              {isResolved ? <CheckCircle2 className="h-2.5 w-2.5" /> : isInProgress ? <Clock className="h-2.5 w-2.5" /> : <AlertCircle className="h-2.5 w-2.5" />}
                              {ticket.status?.replace("_", " ") || "Open"}
                            </span>
                          </div>
                          <p className="text-xs text-foreground/90 leading-relaxed">{ticket.message}</p>
                          {ticket.admin_reply && (
                            <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 space-y-1 mt-1.5">
                              <span className="text-[10px] font-semibold text-emerald-500 block">Reply from Team</span>
                              <p className="text-xs text-foreground leading-relaxed whitespace-pre-wrap">{ticket.admin_reply}</p>
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>

              {/* ADVANCED: RESTORE & DANGER ZONE */}
              <AdvancedSection hint="Restore backup & delete account">
                <div className="p-3.5 surface-instrument rounded-xl space-y-2.5">
                  <div>
                    <span className="text-xs font-semibold text-foreground block">Restore Backup</span>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      Import a previously exported Veril `.JSON` backup file.
                    </p>
                  </div>
                  <input
                    type="file"
                    ref={fileInputRef}
                    onChange={handleRestoreFile}
                    accept=".json,application/json"
                    className="hidden"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isRestoring}
                    onClick={() => !isRestoring && fileInputRef.current?.click()}
                    className="w-full rounded-lg h-10 text-xs font-medium bg-foreground/[0.02] dark:bg-white/[0.02] hover:bg-foreground/[0.06] dark:hover:bg-white/[0.06] border-dashed border-border dark:border-white/[0.14] text-foreground cursor-pointer flex items-center justify-center gap-2"
                  >
                    <Upload className="h-3.5 w-3.5 text-muted-foreground" />
                    {isRestoring ? "Restoring backup..." : "Restore from .JSON Backup"}
                  </Button>
                </div>

                <div className="p-3.5 rounded-xl bg-destructive/5 border border-destructive/25 space-y-2.5">
                  <div className="flex items-center gap-1.5 text-destructive font-semibold text-xs">
                    <Trash2 className="h-3.5 w-3.5" /> Delete Account
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Permanently remove your account, transactions, budgets, and all saved preferences.
                  </p>
                  <Button
                    type="button"
                    onClick={async () => {
                      const confirmText = window.prompt("Type 'DELETE MY DATA' to permanently purge your account:")
                      if (confirmText !== "DELETE MY DATA") {
                        toast.error("Deletion cancelled.")
                        return
                      }
                      const toastId = toast.loading("Deleting account...")
                      try {
                        const res = await fetch("/api/user/erase", { method: "POST" })
                        const data = await res.json()
                        if (data.success) {
                          toast.dismiss(toastId)
                          toast.success("Account deleted.")
                          await signOut()
                        } else {
                          toast.dismiss(toastId)
                          toast.error(data.error || "Failed to delete account.")
                        }
                      } catch {
                        toast.dismiss(toastId)
                        toast.error("Connection error.")
                      }
                    }}
                    variant="outline"
                    className="w-full rounded-lg h-10 text-xs font-semibold bg-destructive/10 text-destructive hover:bg-destructive hover:text-white border-destructive/30 cursor-pointer"
                  >
                    Delete Account & All Data
                  </Button>
                </div>
              </AdvancedSection>
            </TabsContent>

            {/* TAB 7: DEV TOOLS (SUPER USERS ONLY) */}
            {isSuperUser && (
              <TabsContent value="devtools" className="space-y-4 flex-1 overflow-y-auto pr-1 min-h-0">
                <div className="p-4 surface-instrument rounded-[10px] space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[10px] uppercase border border-border dark:border-white/[0.08] rounded-[8px] p-3 bg-foreground/[0.02] dark:bg-white/[0.02]">
                    <div>
                      <span className="text-muted-foreground block text-[8px]">Auth Role:</span>
                      <span className="font-bold text-foreground">{profile?.role ? profile.role.toUpperCase().replace("_", " ") : "Super User"}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground block text-[8px]">Node ID:</span>
                      <span className="font-bold text-foreground truncate block">{user?.id?.slice(0, 8) || "DEV"}...</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground block text-[8px]">Environment:</span>
                      <span className="font-bold text-foreground">{process.env.NODE_ENV?.toUpperCase() || "DEV"}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground block text-[8px]">RLS Security:</span>
                      <span className="font-bold text-emerald-500">ENFORCED</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-3.5 rounded-[8px] border border-border dark:border-white/[0.08] bg-foreground/[0.02] dark:bg-white/[0.02] space-y-2.5 flex flex-col justify-between">
                      <div>
                        <div className="flex items-center gap-1.5 font-bold uppercase text-xs text-foreground">
                          <Rocket className="h-3.5 w-3.5 text-primary" /> Setup Wizard
                        </div>
                        <p className="text-[10px] text-muted-foreground font-sans mt-0.5">
                          Relaunch onboarding setup wizard.
                        </p>
                      </div>
                      <Button 
                        onClick={() => { handleOpenChange(false); router.push("/?onboarding=true"); }}
                        variant="outline" 
                        className="w-full rounded-[8px] uppercase text-[9px] font-bold tracking-widest h-9 bg-foreground/[0.04] dark:bg-white/[0.04] border-border dark:border-white/[0.1] hover:bg-foreground hover:text-background cursor-pointer"
                      >
                        Start Setup Wizard
                      </Button>
                    </div>

                    <div className="p-3.5 rounded-[8px] border border-border dark:border-white/[0.08] bg-foreground/[0.02] dark:bg-white/[0.02] space-y-2.5 flex flex-col justify-between">
                      <div>
                        <div className="flex items-center gap-1.5 font-bold uppercase text-xs text-foreground">
                          <Zap className="h-3.5 w-3.5 text-purple-500" /> Probe AI Bridge
                        </div>
                        <p className="text-[10px] text-muted-foreground font-sans mt-0.5">
                          Test AI model latency probe.
                        </p>
                      </div>
                      <Button 
                        onClick={handlePingGemini}
                        disabled={isPingingAI}
                        variant="outline" 
                        className="w-full rounded-[8px] uppercase text-[9px] font-bold tracking-widest h-9 bg-foreground/[0.04] dark:bg-white/[0.04] border-border dark:border-white/[0.1] hover:bg-foreground hover:text-background cursor-pointer"
                      >
                        {isPingingAI ? "PROBING..." : "TEST AI LATENCY"}
                      </Button>
                    </div>

                    <div className="p-3.5 rounded-[8px] border border-border dark:border-white/[0.08] bg-foreground/[0.02] dark:bg-white/[0.02] space-y-2.5 flex flex-col justify-between">
                      <div>
                        <div className="flex items-center gap-1.5 font-bold uppercase text-xs text-foreground">
                          <Database className="h-3.5 w-3.5 text-amber-500" /> Seed Default Rules
                        </div>
                        <p className="text-[10px] text-muted-foreground font-sans mt-0.5">
                          Force-populate merchant categorization rules.
                        </p>
                      </div>
                      <Button 
                        onClick={handleSeedHabits}
                        disabled={isSeeding}
                        variant="outline" 
                        className="w-full rounded-[8px] uppercase text-[9px] font-bold tracking-widest h-9 bg-foreground/[0.04] dark:bg-white/[0.04] border-border dark:border-white/[0.1] hover:bg-foreground hover:text-background cursor-pointer"
                      >
                        {isSeeding ? "INJECTING..." : "SEED DEFAULT RULES"}
                      </Button>
                    </div>

                    <div className="p-3.5 rounded-[8px] border border-border dark:border-white/[0.08] bg-foreground/[0.02] dark:bg-white/[0.02] space-y-2.5 flex flex-col justify-between">
                      <div>
                        <div className="flex items-center gap-1.5 font-bold uppercase text-xs text-foreground">
                          <FileJson className="h-3.5 w-3.5 text-blue-500" /> Export JSON Log
                        </div>
                        <p className="text-[10px] text-muted-foreground font-sans mt-0.5">
                          Download diagnostic telemetry dump.
                        </p>
                      </div>
                      <Button 
                        onClick={handleExportDiagnostics}
                        variant="outline" 
                        className="w-full rounded-[8px] uppercase text-[9px] font-bold tracking-widest h-9 bg-foreground/[0.04] dark:bg-white/[0.04] border-border dark:border-white/[0.1] hover:bg-foreground hover:text-background cursor-pointer"
                      >
                        DOWNLOAD JSON LOG
                      </Button>
                    </div>
                  </div>
                </div>

                {/* ADMIN FEEDBACK & SUPPORT TICKETS HUB */}
                <div className="p-4 surface-instrument rounded-[10px] space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="font-mono text-xs font-bold uppercase text-foreground flex items-center gap-1.5">
                        <MessageSquare className="h-3.5 w-3.5 text-emerald-500" /> Admin Support & Feedback Hub
                      </span>
                      <span className="font-mono text-[10px] text-muted-foreground block mt-0.5">
                        Review incoming user tickets, send responses, and resolve anomalies.
                      </span>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={loadAdminTickets}
                      disabled={isLoadingAdminTickets}
                      className="h-8 px-2.5 rounded-[7px] text-[10px] font-mono text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      <RefreshCw className={cn("h-3 w-3 mr-1", isLoadingAdminTickets && "animate-spin")} />
                      Refresh
                    </Button>
                  </div>

                  {/* Filter tabs */}
                  <div className="flex items-center gap-1 border-b border-border dark:border-white/[0.08] pb-2 text-[10px] font-mono">
                    {(["all", "open", "in_progress", "resolved"] as const).map((filterVal) => (
                      <button
                        key={filterVal}
                        type="button"
                        onClick={() => setAdminTicketFilter(filterVal)}
                        className={cn(
                          "px-2.5 py-1 rounded-[6px] uppercase font-bold transition-colors cursor-pointer",
                          adminTicketFilter === filterVal
                            ? "bg-foreground text-background"
                            : "bg-foreground/[0.03] dark:bg-white/[0.03] text-muted-foreground hover:text-foreground"
                        )}
                      >
                        {filterVal.replace("_", " ")}
                      </button>
                    ))}
                  </div>

                  {isLoadingAdminTickets ? (
                    <div className="py-8 text-center text-xs font-mono text-muted-foreground flex items-center justify-center gap-2">
                      <RefreshCw className="h-3.5 w-3.5 animate-spin" /> Loading all user tickets...
                    </div>
                  ) : adminTickets.length === 0 ? (
                    <div className="py-6 px-3 rounded-[8px] border border-border dark:border-white/[0.08] bg-foreground/[0.02] dark:bg-white/[0.02] text-center space-y-1">
                      <span className="font-mono text-[11px] font-bold uppercase text-foreground block">No Tickets in this Filter</span>
                      <p className="font-mono text-[10px] text-muted-foreground">All tickets are resolved or no matching reports found.</p>
                    </div>
                  ) : (
                    <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
                      {adminTickets.map((ticket) => {
                        const isResolved = ticket.status === "resolved"
                        const isInProgress = ticket.status === "in_progress"
                        const isReplying = selectedTicketForReply === ticket.id

                        return (
                          <div key={ticket.id} className="p-3.5 rounded-[8px] border border-border dark:border-white/[0.08] bg-foreground/[0.02] dark:bg-white/[0.02] space-y-3 text-xs font-mono">
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                <span className="px-2 py-0.5 rounded-[5px] text-[9px] font-bold uppercase border bg-foreground/[0.04] dark:bg-white/[0.04] border-border dark:border-white/[0.08] text-foreground">
                                  {ticket.category || "GENERAL"}
                                </span>
                                <span className="text-[10px] text-muted-foreground font-mono truncate max-w-[180px]">
                                  {ticket.user_email || "Anonymous"}
                                </span>
                              </div>
                              <span className={cn(
                                "px-2 py-0.5 rounded-[5px] text-[9px] font-bold uppercase border flex items-center gap-1",
                                isResolved && "bg-emerald-500/10 text-emerald-500 border-emerald-500/30",
                                isInProgress && "bg-blue-500/10 text-blue-500 border-blue-500/30",
                                !isResolved && !isInProgress && "bg-amber-500/10 text-amber-500 border-amber-500/30"
                              )}>
                                {ticket.status?.toUpperCase().replace("_", " ") || "OPEN"}
                              </span>
                            </div>

                            <p className="text-[11px] text-foreground/90 font-sans leading-relaxed bg-foreground/[0.03] dark:bg-white/[0.03] p-2.5 rounded-[7px] border border-border dark:border-white/[0.06]">
                              {ticket.message}
                            </p>

                            {ticket.admin_reply && (
                              <div className="p-2.5 rounded-[7px] bg-emerald-500/10 border border-emerald-500/30 space-y-1">
                                <div className="flex items-center justify-between text-[9px] font-bold text-emerald-500 uppercase">
                                  <span>Admin Response:</span>
                                  <span>{ticket.replied_at ? new Date(ticket.replied_at).toLocaleString() : ""}</span>
                                </div>
                                <p className="text-[11px] text-foreground font-mono leading-relaxed whitespace-pre-wrap">
                                  {ticket.admin_reply}
                                </p>
                              </div>
                            )}

                            {isReplying ? (
                              <div className="space-y-2.5 pt-2 border-t border-border dark:border-white/[0.08]">
                                <div className="space-y-1">
                                  <label className="text-[9px] uppercase font-bold text-muted-foreground">Admin Response:</label>
                                  <textarea
                                    value={adminReplyText}
                                    onChange={(e) => setAdminReplyText(e.target.value)}
                                    placeholder="Type response to user (e.g. 'Issue fixed in latest release, thank you!')..."
                                    className="w-full h-20 p-2.5 text-base sm:text-xs bg-background/80 border border-border dark:border-white/[0.1] rounded-[8px] font-sans text-foreground placeholder:text-muted-foreground/40 focus:outline-none focus:border-foreground resize-none"
                                  />
                                </div>

                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-[9px] uppercase font-bold text-muted-foreground">Set Status:</span>
                                    <select
                                      value={adminReplyStatus}
                                      onChange={(e) => setAdminReplyStatus(e.target.value as any)}
                                      className="h-8 px-2 text-[10px] bg-background/80 border border-border dark:border-white/[0.1] rounded-[7px] text-foreground font-mono uppercase cursor-pointer"
                                    >
                                      <option value="resolved">Resolved</option>
                                      <option value="in_progress">In Progress</option>
                                      <option value="open">Open</option>
                                    </select>
                                  </div>

                                  <div className="flex items-center gap-1.5">
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="sm"
                                      onClick={() => setSelectedTicketForReply(null)}
                                      className="h-8 px-2.5 rounded-[7px] text-[10px] font-mono cursor-pointer"
                                    >
                                      Cancel
                                    </Button>
                                    <Button
                                      type="button"
                                      size="sm"
                                      onClick={() => handleUpdateTicket(ticket.id)}
                                      disabled={isSubmittingReply}
                                      className="h-8 px-3 rounded-[7px] text-[10px] font-mono font-bold uppercase bg-foreground text-background hover:bg-foreground/90 cursor-pointer flex items-center gap-1"
                                    >
                                      <Send className="h-3 w-3" /> {isSubmittingReply ? "Sending..." : "Submit Reply"}
                                    </Button>
                                  </div>
                                </div>
                              </div>
                            ) : (
                              <div className="flex items-center justify-between pt-1">
                                <span className="text-[8px] text-muted-foreground/60">
                                  {new Date(ticket.created_at).toLocaleString()}
                                </span>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => {
                                    setSelectedTicketForReply(ticket.id)
                                    setAdminReplyText(ticket.admin_reply || "")
                                    setAdminReplyStatus(ticket.status === "open" ? "resolved" : ticket.status)
                                  }}
                                  className="h-7 px-2.5 rounded-[7px] text-[9px] font-mono uppercase font-bold bg-foreground/[0.04] dark:bg-white/[0.04] hover:bg-foreground hover:text-background border-border dark:border-white/[0.1] cursor-pointer"
                                >
                                  {ticket.admin_reply ? "Edit Reply / Status" : "Reply to User"}
                                </Button>
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              </TabsContent>
            )}
          </Tabs>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}
