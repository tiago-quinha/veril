"use client"

import { DecimalField } from "@/components/ui/input"
import React, { useState, useEffect, useMemo, useRef } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { 
  RefreshCcw, History, Calendar, 
  Clock, Plus, Trash2, Search, Sparkles, ArrowUp
} from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { useSystem } from "@/lib/SystemContext"
import { VerilAIAvatar } from "@/components/ui/veril-ai-avatar"
import { toast } from "sonner"
import { ProLockOverlay } from "@/components/ProLockOverlay"
import { invalidateProjectionCache } from "@/lib/projection-engine"
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle, 
  DialogDescription,
  DialogFooter
} from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue, SelectGroup, SelectLabel } from "@/components/ui/select"
import { createSaveQueue, expiryFromOption } from "@/lib/memory-autosave"
import { Skeleton } from "@/components/ui/skeleton"
import { HorizontalPillBar } from "@/components/ui/horizontal-pill-bar"
import { t as tr, getLocale, dec } from "@/lib/i18n"

interface Memory {
  id: string
  content: string
  category: string
  categoryId?: number | string | null
  createdAt: string
  expiresAt: string | null
  status: "active" | "expired" | string
}

const EXPIRY_LABELS: Record<string, string> = {
  "15mins": "Set Active for 15 Minutes",
  "1hour": "Set Active for 1 Hour",
  "1day": "Set Active for 1 Day (24 hrs)",
  "3days": "Set Active for 3 Days",
  "1week": "Set Active for 1 Week (7 Days)",
  "14days": "Set Active for 14 Days (2 Weeks)",
  "30days": "Set Active for 30 Days (1 Month)",
  "90days": "Set Active for 90 Days (3 Months)",
  "1year": "Set Active for 1 Year (365 Days)",
  "permanent": "Make Permanent (No Expiration)",
  "custom": "Custom Duration (In Days)...",
}

interface VerilAIPageViewProps {
  cycleData: any
  expenses: any[]
  categories: any[]
  initialMemories?: Memory[]
}

export function VerilAIPageView({ cycleData, expenses, categories, initialMemories }: VerilAIPageViewProps) {
  const { profile, user, refreshProfile, isPro, setSettingsOpen, setSettingsActiveTab, setSubscriptionOnly } = useSystem()
  
  // Memories Page States
  const [memories, setMemories] = useState<Memory[]>(initialMemories || [])
  const [activeTab, setActiveTab] = useState<string>("all")
  const [newMemoryText, setNewMemoryText] = useState("")
  const [isLoading, setIsLoading] = useState(!initialMemories)
  const [isSubmitting, setIsSubmitting] = useState(false)

  // Feature: Text search
  const [searchQuery, setSearchQuery] = useState("")

  // Dynamic Animated Placeholder (matching Veril AI)
  const PLACEHOLDER_ROTATION = useMemo(() => [
    tr("Tell Veril AI: 'Going on vacation for 10 days'..."),
    tr("Tell Veril AI: 'Working hybrid this week, less fuel spend'..."),
    tr("Tell Veril AI: 'Strict saving mode, cut dining by 25%'..."),
    tr("Tell Veril AI: 'Pause gym subscription for 1 month'..."),
  ], [])
  const [placeholderIdx, setPlaceholderIdx] = useState(0)

  useEffect(() => {
    if (newMemoryText.trim()) return
    const timer = setInterval(() => {
      setPlaceholderIdx(prev => (prev + 1) % PLACEHOLDER_ROTATION.length)
    }, 3200)
    return () => clearInterval(timer)
  }, [newMemoryText, PLACEHOLDER_ROTATION.length])

  // Feature: Collapsed expired groups
  const [expandedExpiredGroups, setExpandedExpiredGroups] = useState<Set<string>>(new Set())

  // Clickable memory states (Edit Modal)
  const [selectedMemory, setSelectedMemory] = useState<Memory | null>(null)
  const [editContent, setEditContent] = useState("")
  const [editCategory, setEditCategory] = useState<Memory["category"]>("other")
  const [editExpiryOption, setEditExpiryOption] = useState<string>("keep")
  const [customDays, setCustomDays] = useState<string>("7")
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle")
  const [enqueueSave] = useState(createSaveQueue)
  // Last values the server confirmed, for memories with saves still in flight
  const confirmedRef = useRef(new Map<string, { memory: Memory; pending: number }>())
  const customDirtyRef = useRef(false)
  const openMemoryIdRef = useRef<string | null>(null)
  openMemoryIdRef.current = selectedMemory?.id ?? null

  // Fetch all memories on mount/profile change (silent background revalidation if SSR initialMemories exist)
  const fetchMemories = async (silent = false) => {
    if (!silent) setIsLoading(true)
    try {
      const response = await fetch("/api/veril-ai/memory")
      if (response.ok) {
        const data = await response.json()
        setMemories(data.memories || [])
      } else {
        const err = await response.json()
        console.error("Failed to load memories:", err.error)
      }
    } catch (err) {
      console.error("Mainframe error loading memories:", err)
    } finally {
      if (!silent) setIsLoading(false)
    }
  }

  useEffect(() => {
    if (user) {
      fetchMemories(initialMemories !== undefined)
    }
  }, [user])

  // Submit a memory string (from input or 1-tap quick check-in preset)
  const submitMemoryText = async (rawText: string) => {
    const textToSave = rawText.trim()
    if (!textToSave || isSubmitting) return

    if (!isPro) {
      toast.error(tr("Veril AI Context Memory is a Veril PRO feature."), {
        description: tr("Upgrade to PRO to unlock conversational routine tracking and active memory gates."),
      })
      setSettingsActiveTab("pro")
      setSubscriptionOnly(true)
      setSettingsOpen(true)
      return
    }

    setIsSubmitting(true)
    try {
      const response = await fetch("/api/veril-ai/memory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
          text: textToSave
        })
      })

      if (response.ok) {
        const data = await response.json()
        setMemories(data.memories || [])
        setNewMemoryText("")
        toast.success(tr("Context applied"), {
          description: tr("Registered: \"{content}\"", { content: data.memory.content })
        })
        
        // Refresh system context profile and invalidate projection cache
        await refreshProfile()
        invalidateProjectionCache()
        if (typeof window !== "undefined") {
          window.dispatchEvent(new Event("veril_overrides_updated"))
        }
      } else {
        const err = await response.json()
        toast.error(tr("Could not save memory"), { description: err.error || tr("Please try again.") })
      }
    } catch (err) {
      console.error(err)
      toast.error(tr("Connection lost"), { description: tr("Could not reach Veril AI.") })
    } finally {
      setIsSubmitting(false)
    }
  }

  // Handle adding a new memory
  const handleAddMemory = async (e: React.FormEvent) => {
    e.preventDefault()
    await submitMemoryText(newMemoryText)
  }

  // Save a change to an existing memory as soon as it is made
  const saveMemory = async (
    id: string,
    changes: Partial<Pick<Memory, "content" | "category" | "expiresAt">>
  ) => {
    const current = memories.find(m => m.id === id)
    if (!current) return false

    const entry = confirmedRef.current.get(id) ?? { memory: current, pending: 0 }
    entry.pending++
    confirmedRef.current.set(id, entry)

    const withStatus = (m: Memory): Memory => ({
      ...m,
      status: m.expiresAt && new Date(m.expiresAt) < new Date() ? "expired" : "active"
    })
    setMemories(prev => prev.map(m => m.id === id ? withStatus({ ...m, ...changes }) : m))
    setSaveState("saving")

    let ok = false
    let reason = "Check your connection and try again."
    try {
      ok = await enqueueSave(async () => {
        const response = await fetch("/api/veril-ai/memory", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id, ...changes })
        })
        if (!response.ok) {
          const err = await response.json().catch(() => ({}))
          reason = err.error || reason
        }
        return response.ok
      })
    } catch (err) {
      console.error(err)
    }

    if (ok) entry.memory = withStatus({ ...entry.memory, ...changes })
    entry.pending--
    if (entry.pending === 0) {
      confirmedRef.current.delete(id)
      // Show exactly what is stored, undoing anything that failed
      setMemories(prev => prev.map(m => m.id === id ? entry.memory : m))
    }

    if (!ok) {
      setSaveState("error")
      toast.error(tr("Change not saved"), { description: reason })
      if (openMemoryIdRef.current === id) {
        setEditContent(entry.memory.content)
        setEditCategory(entry.memory.category)
        setEditExpiryOption("keep")
      }
      return false
    }

    if (entry.pending === 0) setSaveState("saved")
    await refreshProfile()
    invalidateProjectionCache()
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("veril_overrides_updated"))
    }
    return true
  }

  const commitContent = () => {
    if (!selectedMemory) return
    const current = memories.find(m => m.id === selectedMemory.id)
    if (!current) return
    const next = editContent.trim()
    if (!next) {
      setEditContent(current.content)
    } else if (next !== current.content) {
      saveMemory(current.id, { content: next })
    }
  }

  const commitCustomDays = () => {
    if (!selectedMemory || !customDirtyRef.current) return
    customDirtyRef.current = false
    saveMemory(selectedMemory.id, { expiresAt: expiryFromOption("custom", customDays) })
  }

  const handleExpiryChange = (option: string) => {
    setEditExpiryOption(option)
    customDirtyRef.current = option === "custom"
    if (!selectedMemory || option === "custom" || option === "keep") return
    saveMemory(selectedMemory.id, { expiresAt: expiryFromOption(option, customDays) })
  }

  // Closing the window saves whatever is still only typed
  const closeEditor = () => {
    commitContent()
    if (editExpiryOption === "custom") commitCustomDays()
    setSelectedMemory(null)
  }

  // Handle quick-extending a memory by 7 days (no modal needed)
  const handleQuickExtend = async (mem: Memory, event: React.MouseEvent) => {
    event.stopPropagation()
    if (await saveMemory(mem.id, { expiresAt: expiryFromOption("1week", "") })) {
      toast.success(tr("Extended +7 days"), { description: tr("\"{content}\" extended.", { content: mem.content }) })
    }
  }

  // Handle deleting a memory
  const handleDeleteMemory = async (id: string, event?: React.MouseEvent) => {
    if (event) {
      event.stopPropagation() // Prevent opening modal
    }
    
    if (!confirm(tr("Delete this memory?"))) return
    const originalMemories = [...memories]

    // Optimistically remove the memory card locally immediately
    const updatedMemories = memories.filter(m => m.id !== id)
    setMemories(updatedMemories)

    if (selectedMemory?.id === id) {
      setSelectedMemory(null)
    }

    toast.success(tr("Memory forgotten"), {
      description: tr("Context removed from queries.")
    })

    try {
      // Queued, so a save still in flight can't bring the memory back
      const response = await enqueueSave(() => fetch(`/api/veril-ai/memory?id=${id}`, {
        method: "DELETE"
      }))

      if (!response.ok) {
        const err = await response.json()
        setMemories(originalMemories) // Rollback
        toast.error(tr("Clear action failed"), { description: err.error })
      } else {
        await refreshProfile()
        invalidateProjectionCache()
        if (typeof window !== "undefined") {
          localStorage.removeItem("veril_cycle_overrides")
          window.dispatchEvent(new Event("veril_overrides_updated"))
        }
      }
    } catch (err) {
      console.error(err)
      setMemories(originalMemories) // Rollback
      toast.error(tr("Connection error"), { description: tr("Failed to sync memory deletion.") })
    }
  }

  // Open Edit Modal helper
  const handleCardClick = (mem: Memory) => {
    setSelectedMemory(mem)
    setEditContent(mem.content)
    setEditCategory(mem.category)
    setEditExpiryOption("keep")
    setSaveState("idle")
    customDirtyRef.current = false
  }

  // Compute available category tabs dynamically from user categories & registered memories
  const availableCategoryTabs = useMemo(() => {
    const set = new Set<string>()
    memories.forEach(m => {
      if (m.category) set.add(m.category)
    })
    if (categories && Array.isArray(categories)) {
      categories.forEach(c => {
        if (c.name) set.add(c.name)
      })
    }
    return ["all", ...Array.from(set)]
  }, [memories, categories])

  // Filter memories based on tab selection + text search
  const filteredMemories = useMemo(() => {
    let result = memories
    if (activeTab !== "all") {
      result = result.filter(m => m.category.toLowerCase() === activeTab.toLowerCase())
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase()
      result = result.filter(m => m.content.toLowerCase().includes(q))
    }
    return result
  }, [memories, activeTab, searchQuery])

  // Feature: Summary stats computed from all memories (not filtered)
  const memoryStats = useMemo(() => {
    const now = new Date()
    const soonThresholdMs = 2 * 24 * 60 * 60 * 1000 // 2 days
    let active = 0
    let expiringSoon = 0
    let expired = 0

    memories.forEach(mem => {
      if (mem.status === "expired") {
        expired++
      } else if (mem.expiresAt) {
        const diffMs = new Date(mem.expiresAt).getTime() - now.getTime()
        if (diffMs <= 0) {
          expired++
        } else if (diffMs <= soonThresholdMs) {
          expiringSoon++
          active++ // still active, just flagged
        } else {
          active++
        }
      } else {
        active++ // permanent
      }
    })

    return { active, expiringSoon, expired }
  }, [memories])

  // Group memories by date relative to today
  const groupedMemories = useMemo(() => {
    const groups: { [key: string]: Memory[] } = {}
    
    filteredMemories.forEach(mem => {
      const date = new Date(mem.createdAt)
      const today = new Date()
      const yesterday = new Date(today)
      yesterday.setDate(yesterday.getDate() - 1)

      let key = ""
      if (date.toDateString() === today.toDateString()) {
        key = tr("TODAY")
      } else if (date.toDateString() === yesterday.toDateString()) {
        key = tr("YESTERDAY")
      } else {
        key = date.toLocaleDateString(getLocale(), {
          weekday: "short",
          day: "numeric",
          month: "short",
          year: "numeric"
        }).toUpperCase()
      }

      if (!groups[key]) groups[key] = []
      groups[key].push(mem)
    })

    return groups
  }, [filteredMemories])

  // Map category helper matching /ledger dot + color style
  const getCategoryDetails = (cat: string) => {
    const matchedCategory = (categories || []).find(c => c.name?.toLowerCase() === cat?.toLowerCase())
    if (matchedCategory) {
      return {
        label: matchedCategory.name,
        color: matchedCategory.color || "#10b981"
      }
    }

    switch (cat?.toLowerCase()) {
      case "goal":
        return { label: "Goal", color: "#f59e0b" }
      case "health":
        return { label: "Health Condition", color: "#f43f5e" }
      case "financial":
        return { label: "Financial", color: "#10b981" }
      default:
        return { label: cat || "Other", color: "#71717a" }
    }
  }

  // Feature: Get projection override impact for a memory's category
  const getProjectionImpact = (mem: Memory): string | null => {
    if (mem.status === "expired") return null
    const overrides = profile?.projection_overrides || []
    if (!overrides.length || !mem.categoryId) return null

    const catIdStr = String(mem.categoryId)
    const match = overrides.find((ov: any) => ov.categoryId && String(ov.categoryId) === catIdStr)
    if (!match) return null

    // Determine impact description
    if (match.multiplier !== undefined && match.multiplier !== null && match.multiplier !== 1.0) {
      const pctChange = Math.round((match.multiplier - 1.0) * 100)
      const catDetails = getCategoryDetails(mem.category)
      if (pctChange < 0) {
        return `↓ ${Math.abs(pctChange)}% ${catDetails.label}`
      } else if (pctChange > 0) {
        return `↑ ${pctChange}% ${catDetails.label}`
      } else if (match.multiplier === 0) {
        return `⏸ ${catDetails.label} frozen`
      }
    }
    if (match.fixedDelta) {
      const delta = parseFloat(match.fixedDelta)
      const catDetails = getCategoryDetails(mem.category)
      if (delta < 0) {
        return `↓ €${dec(Math.abs(delta), 0)} ${catDetails.label}`
      } else if (delta > 0) {
        return `↑ €${dec(delta, 0)} ${catDetails.label}`
      }
    }
    return null
  }

  // Calculate remaining duration string
  const getDurationString = (expiresAt: string | null) => {
    if (!expiresAt) return "Permanent"
    
    const expiry = new Date(expiresAt)
    const diffMs = expiry.getTime() - Date.now()

    if (diffMs <= 0) return tr("Expired")
    
    // Sub-minute
    if (diffMs < 60 * 1000) return tr("Expires in < 1m")

    // Sub-hour (e.g. 15m)
    if (diffMs < 60 * 60 * 1000) {
      const mins = Math.ceil(diffMs / (60 * 1000))
      return tr("Expires in {time}", { time: `${mins}m` })
    }

    // Sub-day (e.g. 1h, 2h)
    if (diffMs < 24 * 60 * 60 * 1000) {
      const hours = Math.ceil(diffMs / (60 * 60 * 1000))
      return tr("Expires in {time}", { time: `${hours}h` })
    }

    // Day level (1d to 7d)
    const diffDays = Math.ceil(diffMs / (24 * 60 * 60 * 1000))
    if (diffDays === 1) return tr("Expires tomorrow")
    if (diffDays <= 7) return tr("Expires in {time}", { time: `${diffDays}d` })

    // Week level (1w to 4w)
    if (diffDays <= 30) {
      const weeks = Math.ceil(diffDays / 7)
      return tr("Expires in {time}", { time: `${weeks}w` })
    }

    // Month level (1mo to 11mo)
    if (diffDays <= 365) {
      const months = Math.ceil(diffDays / 30)
      return tr("Expires in {time}", { time: `${months}mo` })
    }

    // Year level (1y+)
    const years = Math.max(1, Math.round(diffDays / 365))
    return tr("Expires in {time}", { time: `${years}y` })
  }

  // Feature: Check if memory is expiring soon (within 24 hours)
  const isExpiringSoon = (mem: Memory): boolean => {
    if (mem.status === "expired" || !mem.expiresAt) return false
    const diffMs = new Date(mem.expiresAt).getTime() - Date.now()
    return diffMs > 0 && diffMs <= 24 * 60 * 60 * 1000
  }

  const openMemory = memories.find(m => m.id === selectedMemory?.id)
  const expiresLabel = openMemory?.expiresAt ? getDurationString(openMemory.expiresAt) : "Permanent"

  // Toggle expired group visibility
  const toggleExpiredGroup = (dateKey: string) => {
    setExpandedExpiredGroups(prev => {
      const next = new Set(prev)
      if (next.has(dateKey)) {
        next.delete(dateKey)
      } else {
        next.add(dateKey)
      }
      return next
    })
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 3 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      className="mx-auto max-w-[1500px] p-3.5 md:p-6 space-y-4 md:space-y-6 pb-36 md:pb-8 w-full"
    >

      {/* 1. Header */}
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-3 md:gap-4 border-b border-foreground/10 pb-3.5 md:pb-5 relative">
        <div className="space-y-2">
          <h1 className="text-4xl md:text-5xl font-bold tracking-tighter uppercase leading-none break-words">{tr("My Memory")}</h1>

          {/* Feature 5: Summary stats bar */}
          {memories.length > 0 && (
            <div className="flex items-center gap-3 text-[9px] md:text-[10px] font-mono tracking-wider text-muted-foreground pt-0.5 select-none">
              <span className="text-foreground/70 font-bold">{tr("{n} active", { n: memoryStats.active })}</span>
              {memoryStats.expiringSoon > 0 && (
                <>
                  <span className="text-muted-foreground/30">·</span>
                  <span className="text-amber-500 font-bold">{memoryStats.expiringSoon}{tr(" expiring soon")}</span>
                </>
              )}
              {memoryStats.expired > 0 && (
                <>
                  <span className="text-muted-foreground/30">·</span>
                  <span>{tr("{n} expired", { n: memoryStats.expired })}</span>
                </>
              )}
            </div>
          )}
        </div>
      </header>

      {/* Centered Content Column */}
      <div className="max-w-[900px] mx-auto w-full space-y-5 md:space-y-6">

      {/* Quick Input Box */}
      {!isPro ? (
        <ProLockOverlay 
          title={tr("Veril AI Context Memory (PRO)")}
          description={tr("Conversational routine tracking, hybrid work overrides, and dynamic active cycle memory gates are exclusive to Veril PRO.")}
          className="rounded-[12px] shadow-xl border border-emerald-500/30"
        />
      ) : (
        <div className="space-y-2">
          <form onSubmit={handleAddMemory} className="relative flex items-center w-full">
            {/* Clean Animated Placeholder Overlay matching Veril AI */}
            {!newMemoryText && (
              <div className="absolute left-4 right-12 pointer-events-none overflow-hidden select-none flex items-center h-full z-10">
                <AnimatePresence mode="wait">
                  <motion.span
                    key={placeholderIdx}
                    initial={{ opacity: 0, y: 4, filter: "blur(2px)" }}
                    animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                    exit={{ opacity: 0, y: -4, filter: "blur(2px)" }}
                    transition={{ duration: 0.28, ease: "easeInOut" }}
                    className="truncate block text-xs sm:text-[13px] text-muted-foreground/60 font-sans leading-none pointer-events-none"
                  >
                    {PLACEHOLDER_ROTATION[placeholderIdx]}
                  </motion.span>
                </AnimatePresence>
              </div>
            )}

            <input
              type="text"
              value={newMemoryText}
              onChange={(e) => setNewMemoryText(e.target.value)}
              disabled={isSubmitting}
              className="w-full pl-4 pr-12 py-2 border border-border bg-secondary/35 outline-none text-base sm:text-[13px] rounded-[10px] text-foreground placeholder:text-muted-foreground/60 focus:border-foreground/30 focus:bg-secondary/50 transition-all h-11 relative z-0"
            />

            <button
              type="submit"
              disabled={!newMemoryText.trim() || isSubmitting}
              className={cn(
                "absolute right-1.5 w-8 h-8 rounded-[8px] flex items-center justify-center transition-all cursor-pointer z-10 shrink-0",
                newMemoryText.trim() && !isSubmitting
                  ? "bg-foreground text-background shadow-md hover:scale-105 active:scale-95"
                  : "bg-secondary/40 text-muted-foreground/30 cursor-not-allowed"
              )}
              title={tr("Ingest Memory")}
            >
              {isSubmitting ? (
                <RefreshCcw className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ArrowUp className="h-4 w-4 stroke-[2.5]" />
              )}
            </button>
          </form>

          {/* Quick Routine Presets (tap to fill & center; tap Send to confirm — prevents accidental submits while scrolling) */}
          <HorizontalPillBar className="border-b-0 pb-0.5 pt-0.5">
            {[
              { label: "Remote week (-40% Transport)", prompt: "Working remotely this week, 40% less transport spend for 7 days" },
              { label: "Cooking at home (-30% Dining)", prompt: "Cooking at home this week, 30% less dining spend for 7 days" },
              { label: "No dining out (7d)", prompt: "Not eating out for the next 7 days, freeze dining spend" },
              { label: "Traveling this week", prompt: "Traveling this week, expect higher transport and dining spend for 7 days" },
            ].map((preset) => {
              const isSelected = newMemoryText === preset.prompt
              return (
                <button
                  key={preset.label}
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setNewMemoryText(preset.prompt)}
                  className={cn(
                    "px-2.5 py-1.5 rounded-lg text-[10px] font-sans font-medium border transition-all shrink-0 whitespace-nowrap cursor-pointer disabled:opacity-50",
                    isSelected
                      ? "bg-foreground text-background border-foreground font-semibold"
                      : "bg-secondary/45 hover:bg-secondary border-border/60 hover:border-foreground/30 text-muted-foreground hover:text-foreground"
                  )}
                >
                  + {tr(preset.label)}
                </button>
              )
            })}
          </HorizontalPillBar>
        </div>
      )}

      {/* Feature 6: Search + Dynamic Filter Tabs */}
      <div className="space-y-2.5">
        {/* Search input */}
        {memories.length > 0 && (
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground/50 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={tr("Search memories...")}
              className="w-full h-9 pl-9 pr-3 text-base sm:text-xs bg-card border border-border/60 rounded-[8px] focus:outline-none focus:border-foreground/30 font-sans text-foreground placeholder:text-muted-foreground/40"
            />
          </div>
        )}

        {/* Category tabs */}
        <HorizontalPillBar className="pb-2">
          {availableCategoryTabs.map(tab => {
            const isActive = activeTab.toLowerCase() === tab.toLowerCase()
            return (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={cn(
                  "px-3 py-1.5 rounded-[7px] text-[9px] font-mono font-bold uppercase tracking-wider border cursor-pointer select-none transition-all shrink-0 whitespace-nowrap",
                  isActive 
                    ? "bg-foreground border-foreground text-background font-black" 
                    : "bg-card border-border/60 text-muted-foreground hover:border-border hover:text-foreground"
                )}
              >
                {tab === "all" ? tr("Timeline") : tab}
              </button>
            )
          })}
        </HorizontalPillBar>
      </div>

      {/* Timeline Feed */}
      {isLoading ? (
        <div className="space-y-5 animate-pulse">
          <div className="space-y-2.5">
            <div className="flex items-center gap-4">
              <Skeleton className="h-3 w-16 rounded-[6px] bg-secondary/50" />
              <div className="h-px bg-border/40 flex-grow" />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="p-4 rounded-[10px] border border-border bg-card/40 space-y-3 min-h-[110px] flex flex-col justify-between">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <Skeleton className="h-3.5 w-16 rounded-[5px] bg-secondary/50" />
                      <Skeleton className="h-3.5 w-12 rounded-[5px] bg-secondary/50" />
                    </div>
                    <Skeleton className="h-3.5 w-full rounded-[5px] bg-secondary/40" />
                    <Skeleton className="h-3.5 w-2/3 rounded-[5px] bg-secondary/40" />
                  </div>
                  <div className="flex justify-between items-center pt-2 border-t border-border/20">
                    <Skeleton className="h-2.5 w-14 rounded-[5px] bg-secondary/50" />
                    <Skeleton className="h-2.5 w-20 rounded-[5px] bg-secondary/50" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : memories.length === 0 ? (
        <div className="p-8 border border-border border-dashed bg-secondary/5 text-center font-mono space-y-2">
          <History className="h-6 w-6 text-muted-foreground/30 mx-auto" />
          <p className="text-[10px] text-muted-foreground uppercase tracking-wider font-bold">{tr("No active memories registered")}</p>
          <p className="text-[10px] text-muted-foreground/50 leading-relaxed font-sans max-w-sm mx-auto">{tr("Ask the Veril AI Assistant in the sidebar or type routines directly above to record them.")}</p>
        </div>
      ) : filteredMemories.length === 0 ? (
        <div className="p-8 border border-border border-dashed bg-secondary/5 text-center font-mono space-y-2">
          <Search className="h-5 w-5 text-muted-foreground/30 mx-auto" />
          <p className="text-[10px] text-muted-foreground uppercase tracking-wider font-bold">
            {searchQuery.trim() ? tr("No memories match your search") : tr("No matching category records found")}
          </p>
        </div>
      ) : (
        <div className="space-y-6 [content-visibility:auto] [contain-intrinsic-size:1px_400px]">
          {Object.keys(groupedMemories).map(dateKey => {
            const allGroupMemories = groupedMemories[dateKey]
            const activeGroupMemories = allGroupMemories.filter(m => m.status !== "expired")
            const expiredGroupMemories = allGroupMemories.filter(m => m.status === "expired")
            const isExpiredGroupExpanded = expandedExpiredGroups.has(dateKey)

            return (
              <div key={dateKey} className="space-y-3">
                {/* Timeline Date Divider */}
                <div className="flex items-center gap-4">
                  <span className="text-[10px] font-mono font-bold tracking-widest text-muted-foreground shrink-0 select-none">
                    {dateKey}
                  </span>
                  <div className="h-px bg-border/40 flex-grow" />
                </div>

                {/* Active Memories */}
                {activeGroupMemories.length > 0 && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {activeGroupMemories.map(mem => {
                      const catDetails = getCategoryDetails(mem.category)
                      const durationStr = getDurationString(mem.expiresAt)
                      const soon = isExpiringSoon(mem)
                      const projectionImpact = getProjectionImpact(mem)

                      return (
                        <div 
                          key={mem.id}
                          onClick={() => handleCardClick(mem)}
                          className={cn(
                            "group p-4 border ledger-border bg-card relative overflow-hidden flex flex-col justify-between transition-all duration-300 cursor-pointer",
                            soon 
                              ? "border-amber-500/40 hover:border-amber-500/60" 
                              : "border-border hover:border-foreground/30 hover:shadow-sm"
                          )}
                        >
                          <div className="space-y-3">
                            {/* Badges & Actions matching /ledger table styling */}
                            <div className="flex items-center justify-between gap-3 select-none">
                              <div className="flex items-center gap-1.5 overflow-hidden text-[9px] md:text-xs font-mono uppercase">
                                <div 
                                  className="h-1.5 w-1.5 rounded-full shrink-0" 
                                  style={{ backgroundColor: catDetails.color }} 
                                />
                                <span className="truncate uppercase font-bold text-foreground/80 tracking-wider text-[9px]">
                                  {tr(catDetails.label)}
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                {/* Feature 3: Quick extend button for expiring-soon cards */}
                                {soon && (
                                  <button
                                    onClick={(e) => handleQuickExtend(mem, e)}
                                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[8px] font-mono font-bold uppercase border border-amber-500/30 text-amber-500 bg-amber-500/5 hover:bg-amber-500/15 transition-colors cursor-pointer"
                                    title={tr("Extend 7 days")}
                                  >
                                    +7d
                                  </button>
                                )}
                                <button 
                                  onClick={(e) => handleDeleteMemory(mem.id, e)}
                                  className="text-muted-foreground hover:text-destructive opacity-40 group-hover:opacity-100 transition-all cursor-pointer"
                                  title={tr("Forget Fact")}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>

                            {/* Fact Content */}
                            <p className="text-xs font-bold text-foreground leading-relaxed">
                              {mem.content}
                            </p>
                          </div>

                          {/* Footer: date left, impact + duration stacked right */}
                          <div className="flex items-end justify-between gap-4 mt-6 pt-2 border-t border-border/20 text-[9px] font-mono text-muted-foreground/60 select-none">
                            <span className="flex items-center gap-1">
                              <Calendar className="h-3 w-3" />
                              {new Date(mem.createdAt).toLocaleDateString(getLocale())}
                            </span>
                            <div className="flex flex-col items-end gap-0.5">
                              {projectionImpact && (
                                <span className="font-mono font-bold text-[9px] text-foreground/80 tracking-tight">
                                  {projectionImpact}
                                </span>
                              )}
                              <span className={cn(
                                "flex items-center gap-1 font-bold",
                                soon ? "text-amber-500" : "text-foreground/75"
                              )}>
                                <Clock className="h-3 w-3" />
                                {durationStr}
                              </span>
                            </div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}

                {/* Expired memories — always visible below active */}
                {expiredGroupMemories.length > 0 && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 opacity-40 hover:opacity-60 transition-opacity">
                    {expiredGroupMemories.map(mem => {
                      const catDetails = getCategoryDetails(mem.category)
                      return (
                        <div 
                          key={mem.id}
                          onClick={() => handleCardClick(mem)}
                          className="group p-4 border border-border/40 ledger-border bg-card flex flex-col justify-between cursor-pointer"
                        >
                          <div className="space-y-3">
                            <div className="flex items-center justify-between gap-3 select-none">
                              <div className="flex items-center gap-1.5 overflow-hidden text-[9px] font-mono uppercase">
                                <div className="h-1.5 w-1.5 rounded-full shrink-0" style={{ backgroundColor: catDetails.color }} />
                                <span className="truncate uppercase font-bold text-foreground/60 tracking-wider text-[9px]">{tr(catDetails.label)}</span>
                              </div>
                              <button onClick={(e) => handleDeleteMemory(mem.id, e)} className="text-muted-foreground hover:text-destructive opacity-40 group-hover:opacity-100 transition-all cursor-pointer">
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                            <p className="text-xs text-foreground/60 leading-relaxed line-through">{mem.content}</p>
                          </div>
                          <div className="flex items-center justify-between gap-4 mt-4 pt-2 border-t border-border/20 text-[9px] font-mono text-muted-foreground/50 select-none">
                            <span className="flex items-center gap-1"><Calendar className="h-3 w-3" />{new Date(mem.createdAt).toLocaleDateString(getLocale())}</span>
                            <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{tr("Expired")}</span>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Edit Memory Modal */}
      <Dialog open={selectedMemory !== null} onOpenChange={(open) => !open && closeEditor()}>
        <DialogContent className="max-w-[440px] bg-popover dark:bg-[#101015] border border-border dark:border-white/[0.12] p-6 rounded-2xl font-sans shadow-[0_24px_64px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.08)]">
          <DialogHeader className="space-y-1.5">
            <DialogTitle className="text-sm font-bold font-mono uppercase tracking-wider text-foreground">{tr("Configure Memory")}</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">{tr("Changes are saved automatically.")}</DialogDescription>
          </DialogHeader>

          {selectedMemory && (
            <div className="space-y-4 py-3">
              {/* Content input */}
              <div className="space-y-1.5">
                <label className="text-[9px] font-mono uppercase tracking-widest text-muted-foreground font-bold">{tr("Fact Content")}</label>
                <input
                  type="text"
                  value={editContent}
                  onChange={(e) => setEditContent(e.target.value)}
                  onBlur={commitContent}
                  onKeyDown={(e) => e.key === "Enter" && commitContent()}
                  className="w-full h-10 px-3 text-base sm:text-xs bg-foreground/[0.04] dark:bg-white/[0.04] border border-border dark:border-white/[0.12] focus:outline-none focus:border-foreground/50 rounded-[8px] text-foreground font-medium"
                />
              </div>

              {/* Category Select */}
              <div className="space-y-1.5">
                <label className="text-[9px] font-mono uppercase tracking-widest text-muted-foreground font-bold">{tr("Category Class")}</label>
                <Select
                  value={editCategory}
                  onValueChange={(val) => {
                    const next = String(val || "financial")
                    setEditCategory(next)
                    saveMemory(selectedMemory.id, { category: next })
                  }}
                >
                  <SelectTrigger className="w-full h-10 px-3">
                    {(() => {
                      const matchedFinancial = categories?.find((c: any) => c.name.toLowerCase() === editCategory.toLowerCase())
                      if (matchedFinancial) {
                        return (
                          <div className="flex items-center gap-2 overflow-hidden">
                            <div className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: matchedFinancial.color }} />
                            <span className="truncate">{matchedFinancial.name}</span>
                          </div>
                        )
                      }
                      const tags: Record<string, string> = { goal: "Goal", health: "Health Condition", financial: "Financial", other: "Other" }
                      return <span className="truncate">{tags[editCategory] ?? editCategory}</span>
                    })()}
                  </SelectTrigger>
                  <SelectContent>
                    {categories && categories.length > 0 && (
                      <SelectGroup>
                        <SelectLabel>{tr("Financial Categories")}</SelectLabel>
                        {categories.map((cat: any) => (
                          <SelectItem key={cat.id} value={cat.name}>
                            <div className="flex items-center gap-2">
                              <div className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: cat.color }} />
                              <span>{cat.name}</span>
                            </div>
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    )}
                    <SelectGroup>
                      <SelectLabel>{tr("Context & Lifestyle Tags")}</SelectLabel>
                      <SelectItem value="goal">{tr("Goal")}</SelectItem>
                      <SelectItem value="health">{tr("Health Condition")}</SelectItem>
                      <SelectItem value="financial">{tr("Financial")}</SelectItem>
                      <SelectItem value="other">{tr("Other")}</SelectItem>
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>

              {/* Expiry Selector */}
              <div className="space-y-1.5">
                <label className="text-[9px] font-mono uppercase tracking-widest text-muted-foreground font-bold">{tr("Context Duration / Expiration")}</label>
                <Select value={editExpiryOption} onValueChange={(val) => val && handleExpiryChange(String(val))}>
                  <SelectTrigger className="w-full h-10 px-3">
                    <SelectValue>
                      {EXPIRY_LABELS[editExpiryOption] ?? tr("Keep Current ({expiresLabel})", { expiresLabel: expiresLabel })}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="keep">{tr("Keep Current (")}{expiresLabel})</SelectItem>
                    <SelectItem value="15mins">{tr("Set Active for 15 Minutes")}</SelectItem>
                    <SelectItem value="1hour">{tr("Set Active for 1 Hour")}</SelectItem>
                    <SelectItem value="1day">{tr("Set Active for 1 Day (24 hrs)")}</SelectItem>
                    <SelectItem value="3days">{tr("Set Active for 3 Days")}</SelectItem>
                    <SelectItem value="1week">{tr("Set Active for 1 Week (7 Days)")}</SelectItem>
                    <SelectItem value="14days">{tr("Set Active for 14 Days (2 Weeks)")}</SelectItem>
                    <SelectItem value="30days">{tr("Set Active for 30 Days (1 Month)")}</SelectItem>
                    <SelectItem value="90days">{tr("Set Active for 90 Days (3 Months)")}</SelectItem>
                    <SelectItem value="1year">{tr("Set Active for 1 Year (365 Days)")}</SelectItem>
                    <SelectItem value="permanent">{tr("Make Permanent (No Expiration)")}</SelectItem>
                    <SelectItem value="custom">{tr("Custom Duration (In Days)...")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Custom Days Input */}
              {editExpiryOption === "custom" && (
                <div className="space-y-1.5 animate-fade-in">
                  <label className="text-[9px] font-mono uppercase tracking-widest text-muted-foreground font-bold">{tr("Active Duration (Number of Days)")}</label>
                  <DecimalField
                    type="number"
                    min="1"
                    max="365"
                    value={customDays}
                    onChange={(e) => {
                      customDirtyRef.current = true
                      setCustomDays(e.target.value)
                    }}
                    onBlur={commitCustomDays}
                    onKeyDown={(e) => e.key === "Enter" && commitCustomDays()}
                    placeholder={tr("Enter days (e.g. 14)")}
                    className="w-full h-10 px-3 text-base sm:text-xs bg-foreground/[0.04] dark:bg-white/[0.04] border border-border dark:border-white/[0.12] focus:outline-none focus:border-foreground/50 rounded-[8px] text-foreground font-mono"
                  />
                </div>
              )}
            </div>
          )}

          <DialogFooter className="flex flex-col sm:flex-row gap-2 mt-4 pt-3 border-t border-border dark:border-white/[0.08]">
            <Button
              variant="outline"
              onClick={(e) => selectedMemory && handleDeleteMemory(selectedMemory.id)}
              className="h-9 rounded-[8px] border border-destructive/30 bg-destructive/5 hover:bg-destructive/15 text-destructive font-mono text-[10px] uppercase font-bold tracking-wider px-4 sm:mr-auto cursor-pointer"
            >
              <Trash2 className="h-3 w-3 mr-1.5" />{tr("Forget")}</Button>
            <span role="status" className="self-center text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
              {saveState === "saving" && tr("Saving…")}
              {saveState === "saved" && tr("✓ Saved")}
              {saveState === "error" && <span className="text-destructive">{tr("Not saved")}</span>}
            </span>
            <Button
              onClick={closeEditor}
              className="h-9 rounded-[8px] bg-foreground text-background hover:bg-foreground/90 font-mono text-[10px] uppercase font-bold tracking-wider px-5 cursor-pointer"
            >{tr("Done")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      </div>
    </motion.div>
  )
}
