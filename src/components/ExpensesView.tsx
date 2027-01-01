"use client"

import { useState, useMemo, useEffect, useTransition, useCallback, memo, useDeferredValue, useRef } from "react"
import { createPortal } from "react-dom"
import { useSearchParams } from "next/navigation"
import { motion, AnimatePresence, useDragControls, useMotionValue, useTransform } from "framer-motion"
import { supabase } from "@/lib/supabase"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Badge } from "@/components/ui/badge"
import { toast } from "sonner"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Plus, Trash2, Search, Upload, FileText, Check, Loader2, Landmark, Edit2, X, ChevronDown, SlidersHorizontal, Filter, AlertTriangle, Flame, RotateCcw, List, Info, CheckCircle2, Activity, Cpu, ShieldCheck, Camera, Square, Wand2, ScanText, Mic } from "lucide-react"
import { useVoiceRecorder } from "@/hooks/useVoiceRecorder"
import { cn } from "@/lib/utils"
import { AuditTracePanel } from "@/components/AuditTracePanel"
import { MerchantTile } from "@/components/ui/merchant-tile"
import { TactileAmountKeypad } from "@/components/ui/tactile-keypad"
import { HorizontalPillBar } from "@/components/ui/horizontal-pill-bar"
import { SwipeableLedgerCard } from "@/components/ui/swipeable-ledger-card"
import { cardStyle } from "@/components/WalletCard"
import { CurrencyFigure } from "@/components/ui/currency-figure"
import { SegmentedControl } from "@/components/ui/segmented-control"
import { BLENDER_EASE } from "@/components/ui/collapsible-section"
import { enrichMerchant, formatSourceLabel } from "@/lib/merchant-enrichment"
import { useSystem } from "@/lib/SystemContext"
import { getAIHeaders } from "@/lib/ai-client"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogDescription } from "@/components/ui/dialog"
import { Checkbox } from "@/components/ui/checkbox"

import { MagneticButton } from "@/components/unlumen-ui/magnetic-button"
import { GlowingBadge } from "@/components/unlumen-ui/glowing-badge"
import { PrivacyValue } from "@/components/ui/privacy-value"
import { Tilt } from "@/components/unlumen-ui/tilt"
import { ClippedCircle } from "@/components/unlumen-ui/clipped-circle"
import { FloatingTooltip } from "@/components/unlumen-ui/floating-tooltip"
import { UnnamedTransactionResolver } from "@/components/UnnamedTransactionResolver"
import { ReceiptScannerDrawer } from "@/components/ReceiptScannerDrawer"
import { OfflineSyncBanner } from "@/components/OfflineSyncBanner"
import { 
  parseUniversalCsv, 
  parseMultiLineStatement, 
  reconcileParsedTransactions, 
  disambiguateSignBySemantics,
  MULTI_LANG_OUTFLOW_KW,
  MULTI_LANG_INFLOW_KW
} from "@/lib/csv-bank-parser"

interface Category {
  id: number
  name: string
  color: string
  icon?: string
}

interface Rule {
  id: number
  keyword: string
  category_id: number
}

interface Expense {
  id: string
  amount: string | number
  merchant: string
  date: string
  source: string
  category_id?: number | null
  raw_text?: string
  is_anomaly?: boolean
}

interface Cycle {
  id: string
  label: string
  startDate: string
  endDate: string | null
  paycheckAmount: number
}

interface ExpensesViewProps {
  initialExpenses: Expense[]
  categories: Category[]
  initialRules: Rule[]
  cycles?: Cycle[]
  currentCycleId?: string
}

export function ExpensesView({ initialExpenses, categories: initialCategories, initialRules, cycles, currentCycleId }: ExpensesViewProps) {
  const [categories, setCategories] = useState<Category[]>(initialCategories)

  const [expenses, setExpenses] = useState<Expense[]>(() => {
    if (typeof window !== "undefined") {
      const cached = sessionStorage.getItem("veril_cache_expenses")
      if (cached && initialExpenses.length === 0) {
        try { return JSON.parse(cached) } catch {}
      }
    }
    return initialExpenses
  })
  const [rules, setRules] = useState<Rule[]>(initialRules)
  const searchParams = useSearchParams()
  const [activeTab, setActiveTab] = useState(() => searchParams?.get("tab") || "history")
  const [visitedTabs, setVisitedTabs] = useState<{ rules: boolean; ingest: boolean }>(() => ({
    rules: searchParams?.get("tab") === "rules",
    ingest: searchParams?.get("tab") === "ingest",
  }))

  const handleSelectTab = useCallback((val: string) => {
    setActiveTab(val)
    if (val === "rules") setVisitedTabs((prev) => (prev.rules ? prev : { ...prev, rules: true }))
    if (val === "ingest") setVisitedTabs((prev) => (prev.ingest ? prev : { ...prev, ingest: true }))
  }, [])

  const [isDesktopViewport, setIsDesktopViewport] = useState<boolean>(false)
  useEffect(() => {
    if (typeof window === "undefined") return
    const mq = window.matchMedia("(min-width: 768px)")
    setIsDesktopViewport(mq.matches)
    const onChange = (e: MediaQueryListEvent) => setIsDesktopViewport(e.matches)
    mq.addEventListener("change", onChange)
    return () => mq.removeEventListener("change", onChange)
  }, [])

  const handleResolverTxUpdated = useCallback((updatedTx: any) => {
    setExpenses((prev) => prev.map((e) => (e.id === updatedTx.id ? { ...e, ...updatedTx } : e)))
  }, [])

  const ingestVoice = useVoiceRecorder({
    mode: "ingest",
    onTranscript: (transcript) => {
      setExtractText((prev) => (prev.trim() ? `${prev.trimEnd()}\n${transcript}` : transcript))
      toast.success("Voice note transcribed")
    },
  })

  useEffect(() => {
    const tabParam = searchParams?.get("tab")
    if (tabParam && (tabParam === "history" || tabParam === "rules" || tabParam === "ingest")) {
      handleSelectTab(tabParam)
    }
    const actionParam = searchParams?.get("action")
    if (actionParam === "add") {
      setIsAddOpen(true)
    } else if (actionParam === "scan") {
      setIsCameraReceiptOpen(true)
    }
  }, [searchParams])
  const [isCategorizing, setIsCategorizing] = useState(false)
  const categorizeAbortRef = useRef<{ aborted: boolean; controller: AbortController | null }>({
    aborted: false,
    controller: null,
  })
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [editingMerchantId, setEditingMerchantId] = useState<string | null>(null)
  const [editingMerchantValue, setEditingMerchantValue] = useState("")
  const [editingDateId, setEditingDateId] = useState<string | null>(null)
  const [editingDateValue, setEditingDateValue] = useState("")
  const [categoryPickerTarget, setCategoryPickerTarget] = useState<{
    id: string
    currentCategoryId: number | null
    merchant: string
  } | null>(null)
  const categoryById = useMemo(() => {
    const map = new Map<string, Category>()
    for (const c of categories) map.set(String(c.id), c)
    return map
  }, [categories])
  
  const { setAuditPanelOpen, setActiveTransactionId, refreshData, profile, currencySymbol, aiProvider, customApiKey, isPro, setSettingsOpen, setSettingsActiveTab, setSubscriptionOnly, user } = useSystem()

  // Avoid synchronous JSON.stringify of 1,000+ rows on every render/edit (main-thread stall)

  // Sync state when parent server components re-fetch and refresh props
  useEffect(() => {
    setExpenses(initialExpenses)
  }, [initialExpenses])

  useEffect(() => {
    if (initialCategories && initialCategories.length > 0) {
      setCategories(initialCategories)
    } else {
      supabase
        .from("categories")
        .select("*")
        .order("name")
        .then(({ data }) => {
          if (data && data.length > 0) setCategories(data)
        })
    }
  }, [initialCategories])

  useEffect(() => {
    setRules(initialRules)
  }, [initialRules])

  const [selectedCycleId, setSelectedCycleId] = useState<string>(currentCycleId || cycles?.[0]?.id || "")

  useEffect(() => {
    if (currentCycleId) {
      setSelectedCycleId(currentCycleId)
    }
  }, [currentCycleId])

  const currentCycle = useMemo(() => {
    if (!cycles || cycles.length === 0) return null
    const activeId = selectedCycleId || currentCycleId
    if (activeId) {
      return cycles.find(c => c.id === activeId) || cycles[0]
    }
    return cycles[0]
  }, [cycles, currentCycleId, selectedCycleId])

  const cycleExpenses = useMemo(() => {
    if (!currentCycle) return []
    const start = new Date(currentCycle.startDate)
    const end = currentCycle.endDate ? new Date(currentCycle.endDate) : null
    
    return expenses.filter(e => {
      const d = new Date(e.date)
      const dTime = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
      const sTime = new Date(start.getFullYear(), start.getMonth(), start.getDate()).getTime()
      const eTime = end ? new Date(end.getFullYear(), end.getMonth(), end.getDate()).getTime() : null
      
      return dTime >= sTime && (!eTime || dTime <= eTime)
    })
  }, [expenses, currentCycle])

  const totalOut = useMemo(() => cycleExpenses
    .filter(e => parseFloat(e.amount as string) < 0)
    .reduce((sum, e) => sum + Math.abs(parseFloat(e.amount as string)), 0), [cycleExpenses])

  const totalIn = useMemo(() => cycleExpenses
    .filter(e => parseFloat(e.amount as string) > 0)
    .reduce((sum, e) => sum + parseFloat(e.amount as string), 0), [cycleExpenses])

  const daysElapsed = useMemo(() => {
    if (!currentCycle) return 1
    const today = new Date()
    const start = new Date(currentCycle.startDate)
    const startUtc = Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate())
    const todayUtc = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())
    const diffDays = Math.floor((todayUtc - startUtc) / (1000 * 60 * 60 * 24))
    return Math.max(1, diffDays + 1)
  }, [currentCycle])

  const spendingLimit = profile?.target_monthly_spend || 1500

  useEffect(() => {
    if (typeof window !== "undefined") {
      const unclassifiedCount = expenses.filter(e => !e.category_id).length;
      
      const spendingByCategory: { name: string; value: number }[] = categories.map(cat => {
        const spent = cycleExpenses
          .filter(exp => exp.category_id === cat.id && parseFloat(exp.amount as string) < 0)
          .reduce((sum, exp) => sum + Math.abs(parseFloat(exp.amount as string) || 0), 0)
        return { name: cat.name, value: spent }
      }).filter(c => c.value > 0).sort((a, b) => b.value - a.value);

      const topExpenses = cycleExpenses
        .filter(e => parseFloat(e.amount as string) < 0)
        .sort((a, b) => parseFloat(a.amount as string) - parseFloat(b.amount as string))
        .slice(0, 10)
        .map(e => ({ date: e.date, merchant: e.merchant, amount: e.amount, category_id: e.category_id }));

      const recentExpenses = [...cycleExpenses]
        .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
        .slice(0, 10)
        .map(e => ({ date: e.date, merchant: e.merchant, amount: e.amount, category_id: e.category_id }));

      const variableOut = cycleExpenses
        .filter(e => parseFloat(e.amount as string) < 0 && !e.is_anomaly)
        .reduce((sum, e) => sum + Math.abs(parseFloat(e.amount as string)), 0);
      const effectiveDays = Math.max(1, daysElapsed);
      const dailyVariableBurn = parseFloat((variableOut / effectiveDays).toFixed(2));
      const daysRemaining = Math.max(1, 30 - Math.min(30, daysElapsed));

      (window as any).__veril_cycle_telemetry = {
        totalIn,
        totalOut,
        currentBalance: totalIn - totalOut, // net delta
        velocity: 1.0,
        daysElapsed,
        daysRemaining,
        daysLeft: daysRemaining,
        dailyVariableBurn,
        currentDailyVariableBurn: dailyVariableBurn,
        blendedDailyBurn: dailyVariableBurn,
        spendingLimit,
        categories: spendingByCategory,
        netDelta: totalIn - totalOut,
        totalExpenses: expenses.length,
        unclassifiedCount,
        recentExpense: expenses[0] || null,
        categoriesCount: categories.length,
        topExpenses,
        recentExpenses
      };
      window.dispatchEvent(new Event("veril_telemetry_updated"));
    }
  }, [expenses, categories, cycleExpenses, totalIn, totalOut, daysElapsed, spendingLimit, profile])

  // --- Filtering States ---
  const [isFiltersVisible, setIsFiltersVisible] = useState(false)
  const [filterSearch, setFilterSearch] = useState("")
  const [filterCategory, setFilterCategory] = useState<string>("ALL")
  const [filterType, setFilterType] = useState<"all" | "inflow" | "outflow">("all")
  const [filterSource, setFilterSource] = useState<string>("ALL")
  const [filterDatePreset, setFilterDatePreset] = useState<string>("all")
  const [filterStartDate, setFilterStartDate] = useState("")
  const [filterEndDate, setFilterEndDate] = useState("")
  const [filterMinAmount, setFilterMinAmount] = useState("")
  const [filterMaxAmount, setFilterMaxAmount] = useState("")

  const uniqueSources = useMemo(() => {
    const sources = new Set<string>()
    expenses.forEach(e => {
      if (e.source) sources.add(e.source)
    })
    return Array.from(sources).sort()
  }, [expenses])

  const activeCycle = currentCycle

  const dateBoundaries = useMemo(() => {
    const today = new Date()
    let start = new Date(0)
    let end = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 23, 59, 59, 999)

    if (filterDatePreset === "cycle" && activeCycle) {
      start = new Date(activeCycle.startDate)
      if (activeCycle.endDate) {
        end = new Date(activeCycle.endDate)
      } else {
        end = new Date()
        end.setDate(end.getDate() + 1)
      }
    } else if (filterDatePreset === "30days") {
      start = new Date()
      start.setDate(today.getDate() - 30)
    } else if (filterDatePreset === "90days") {
      start = new Date()
      start.setDate(today.getDate() - 90)
    } else if (filterDatePreset === "ytd") {
      start = new Date(today.getFullYear(), 0, 1)
    } else if (filterDatePreset === "custom") {
      if (filterStartDate) start = new Date(filterStartDate)
      if (filterEndDate) {
        end = new Date(filterEndDate)
        end.setHours(23, 59, 59, 999)
      }
    }

    return { start, end }
  }, [filterDatePreset, activeCycle, filterStartDate, filterEndDate])

  useEffect(() => {
    if (selectedIds.size > 0) {
      document.body.setAttribute("data-bulk-active", "true")
    } else {
      document.body.removeAttribute("data-bulk-active")
    }
    return () => {
      document.body.removeAttribute("data-bulk-active")
    }
  }, [selectedIds.size])

  // Listen to global transaction updates across any resolver drawer
  useEffect(() => {
    const handleTxUpdated = (e: any) => {
      const updatedTx = e.detail
      if (updatedTx?.id) {
        setExpenses(prev => prev.map(item => String(item.id) === String(updatedTx.id) ? { ...item, ...updatedTx } : item))
      }
    }
    window.addEventListener("verilTransactionUpdated", handleTxUpdated)
    return () => window.removeEventListener("verilTransactionUpdated", handleTxUpdated)
  }, [])

  const deferredSearch = useDeferredValue(filterSearch)

  const filteredExpenses = useMemo(() => {
    const query = deferredSearch.trim().toLowerCase()
    const startTs = dateBoundaries.start.getTime()
    const endTs = dateBoundaries.end.getTime()
    return expenses.filter(exp => {
      // 1. Search Query
      if (query !== "") {
        const merchantMatch = exp.merchant?.toLowerCase().includes(query)
        const rawTextMatch = exp.raw_text?.toLowerCase().includes(query)
        if (!merchantMatch && !rawTextMatch) return false
      }

      // 2. Category
      if (filterCategory !== "ALL") {
        if (filterCategory === "UNCATEGORIZED") {
          if (exp.category_id !== null && exp.category_id !== undefined) return false
        } else {
          if (exp.category_id?.toString() !== filterCategory) return false
        }
      }

      // 3. Record Type
      const amt = parseFloat(exp.amount.toString()) || 0
      if (filterType === "inflow" && amt <= 0) return false
      if (filterType === "outflow" && amt >= 0) return false

      // 4. Source
      if (filterSource !== "ALL") {
        if (exp.source !== filterSource) return false
      }

      // 5. Date Boundaries
      const expTs = Date.parse(exp.date)
      if (expTs < startTs || expTs > endTs) return false

      // 6. Amount Range
      if (filterMinAmount !== "") {
        const minVal = parseFloat(filterMinAmount)
        if (!isNaN(minVal) && Math.abs(amt) < minVal) return false
      }
      if (filterMaxAmount !== "") {
        const maxVal = parseFloat(filterMaxAmount)
        if (!isNaN(maxVal) && Math.abs(amt) > maxVal) return false
      }

      return true
    })
  }, [expenses, deferredSearch, filterCategory, filterType, filterSource, dateBoundaries, filterMinAmount, filterMaxAmount])

  const hasActiveFilters = useMemo(() => {
    return (
      filterSearch !== "" ||
      filterCategory !== "ALL" ||
      filterType !== "all" ||
      filterSource !== "ALL" ||
      filterDatePreset !== "all" ||
      filterMinAmount !== "" ||
      filterMaxAmount !== ""
    )
  }, [filterSearch, filterCategory, filterType, filterSource, filterDatePreset, filterMinAmount, filterMaxAmount])

  const handleResetFilters = () => {
    setFilterSearch("")
    setFilterCategory("ALL")
    setFilterType("all")
    setFilterSource("ALL")
    setFilterDatePreset("all")
    setFilterStartDate("")
    setFilterEndDate("")
    setFilterMinAmount("")
    setFilterMaxAmount("")
    setCurrentPage(1)
  }

  // Pagination & High-Performance Memoization
  const [currentPage, setCurrentPage] = useState(1)
  const pageSize = 20

  const totalPages = Math.ceil(filteredExpenses.length / pageSize)
  const paginatedExpenses = useMemo(() => {
    return filteredExpenses.slice((currentPage - 1) * pageSize, currentPage * pageSize)
  }, [filteredExpenses, currentPage])

  useEffect(() => {
    if (currentPage > totalPages && totalPages > 0) {
      setCurrentPage(totalPages)
    }
  }, [totalPages, currentPage])

  const summaryStats = useMemo(() => {
    let inflow = 0
    let outflow = 0
    for (let i = 0; i < filteredExpenses.length; i++) {
      const amt = parseFloat(filteredExpenses[i].amount.toString()) || 0
      if (amt > 0) inflow += amt
      else if (amt < 0) outflow += Math.abs(amt)
    }
    return {
      total: filteredExpenses.length,
      inflow: inflow.toFixed(2),
      outflow: outflow.toFixed(2)
    }
  }, [filteredExpenses])

  // New Rule State
  const [newRuleKeyword, setNewRuleKeyword] = useState("")
  const [newRuleCategoryId, setNewRuleCategoryId] = useState("")

  // Manual Ingestion State
  const [isAddOpen, setIsAddOpen] = useState(false)
  const [isCameraReceiptOpen, setIsCameraReceiptOpen] = useState(false)
  const [mounted, setMounted] = useState(false)
  const sheetDragControls = useDragControls()
  const sheetDragY = useMotionValue(0)
  const sheetBackdropOpacity = useTransform(sheetDragY, [0, 320], [1, 0])

  const handleFabIngestClick = useCallback(() => {
    handleSelectTab("ingest")
    window.scrollTo({ top: 0, behavior: "instant" })
  }, [handleSelectTab])

  const handleFabAddTransactionClick = useCallback(() => {
    setIsAddOpen(true)
  }, [])

  const handleFabScanReceiptClick = useCallback(() => {
    setIsCameraReceiptOpen(true)
  }, [])

  useEffect(() => {
    setMounted(true)
  }, [])

  useEffect(() => {
    if (isAddOpen) {
      const orig = document.body.style.overflow
      document.body.style.overflow = "hidden"
      return () => {
        document.body.style.overflow = orig
      }
    }
  }, [isAddOpen])

  // Deletion confirmation custom dialog states (Jakob's Law UX alignment)
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)
  const [pendingUndoDelete, setPendingUndoDelete] = useState<{
    expense: Expense
    index: number
    key: number
  } | null>(null)
  const undoTimerRef = useRef<number | null>(null)
  const pendingUndoRef = useRef<{ expense: Expense; index: number } | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; type: "transaction" | "rule" } | null>(null)

  // Ingestion Node State
  const [extractText, setExtractText] = useState("")
  const [parsedData, setParsedData] = useState<{
    startDate: string
    startBalance: number
    month: number
    year: number
    transactions: {
      id: string
      amount: number
      merchant: string
      date: string
      raw_text: string
      isIncome: boolean
      category_id: number | null
      checked: boolean
    }[]
  } | null>(null)
  const [isIngesting, setIsIngesting] = useState(false)
  const [isAiParsing, setIsAiParsing] = useState(false)
  const [aiThinkingStage, setAiThinkingStage] = useState<number>(0)
  const [aiThinkingProgress, setAiThinkingProgress] = useState<number>(0)

  const matchCategory = (merchantStr: string, rulesList: Rule[], categoriesList: Category[]) => {
    const lowerMerchant = merchantStr.toLowerCase()
    const matchedRule = rulesList.find(rule => lowerMerchant.includes(rule.keyword.toLowerCase()))
    if (matchedRule) {
      return matchedRule.category_id
    }
    
    // Check local hardcoded keywords
    const localCat = getLocalCategory(merchantStr)
    if (localCat) {
      return localCat.id
    }
    
    return null
  }

  const runProAiThinkingPipeline = async (textToProcess: string) => {
    if (!textToProcess.trim()) {
      toast.error("Please paste statement text or upload a file first.")
      return
    }

    setIsAiParsing(true)
    setAiThinkingStage(1)
    setAiThinkingProgress(15)

    try {
      // Stage 1: Optical Grid & Spatial Stream Extraction
      await new Promise(r => setTimeout(r, 450))
      setAiThinkingStage(2)
      setAiThinkingProgress(40)

      // Stage 2: Balance Delta Solving
      await new Promise(r => setTimeout(r, 450))
      setAiThinkingStage(3)
      setAiThinkingProgress(70)

      // Stage 3 & 4: Neural Disambiguation & Parity Check while waiting for AI API
      const aiPromise = fetch("/api/ingest/ai-parse", {
        method: "POST",
        headers: getAIHeaders(aiProvider, customApiKey),
        body: JSON.stringify({ text: textToProcess })
      })

      const [res] = await Promise.all([
        aiPromise,
        new Promise(r => setTimeout(r, 650))
      ])

      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "AI parsing failed")
      if (!data.transactions || data.transactions.length === 0) {
        throw new Error("AI could not detect valid transactions in this statement.")
      }

      setAiThinkingStage(4)
      setAiThinkingProgress(95)
      await new Promise(r => setTimeout(r, 400))
      setAiThinkingProgress(100)

      const rawTxs = data.transactions.map((tx: any, index: number) => {
        let amtVal = typeof tx.amount === "number" ? tx.amount : parseFloat(tx.amount) || 0
        const merch = (tx.merchant || "Unknown Merchant").trim()
        const rawLower = (tx.raw_text || merch).toLowerCase()

        // Multi-lingual semantic check safety net
        if (amtVal > 0 && MULTI_LANG_OUTFLOW_KW.some(kw => rawLower.includes(kw) || merch.toLowerCase().includes(kw))) {
          if (!MULTI_LANG_INFLOW_KW.some(kw => rawLower.includes(kw) || merch.toLowerCase().includes(kw))) {
            amtVal = -amtVal
          }
        }

        const isInc = amtVal > 0
        const catId = matchCategory(merch, rules, categories)

        return {
          id: `ai-${index}-${Date.now()}`,
          amount: amtVal,
          merchant: merch,
          date: new Date(tx.date || new Date()).toISOString(),
          raw_text: tx.raw_text || merch,
          isIncome: isInc,
          category_id: catId,
          checked: true
        }
      })

      const reconciled = reconcileParsedTransactions(rawTxs, data.startBalance || 0)

      setParsedData({
        startDate: data.startDate || `${data.year}-${String(data.month).padStart(2, '0')}-01`,
        startBalance: reconciled.initialBalance,
        month: data.month || new Date().getMonth() + 1,
        year: data.year || new Date().getFullYear(),
        transactions: reconciled.transactions
      })

      toast.success(`Veril AI processed ${reconciled.transactions.length} transactions with verified parity!`)
    } catch (err: any) {
      console.error(err)
      toast.error(`Import error: ${err.message}`)
    } finally {
      setIsAiParsing(false)
      setAiThinkingStage(0)
      setAiThinkingProgress(0)
    }
  }

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (file.name.endsWith(".pdf")) {
      const toastId = toast.loading(`Extracting text from PDF: ${file.name}...`)
      try {
        const arrayBuffer = await file.arrayBuffer()
        const res = await fetch("/api/ingest/parse-pdf", {
          method: "POST",
          headers: {
            "Content-Type": "application/octet-stream"
          },
          body: arrayBuffer
        })
        const data = await res.json()
        if (!res.ok) throw new Error(data.error || "Failed to extract PDF text")
        
        setExtractText(data.text)
        toast.success(`Successfully loaded and extracted PDF text!`, { id: toastId })
        
        if (isPro) {
          runProAiThinkingPipeline(data.text)
        } else {
          setTimeout(() => {
            handleParseExtract(data.text)
          }, 100)
        }
      } catch (err: any) {
        console.error(err)
        toast.error(`PDF Import error: ${err.message}`, { id: toastId })
      }
    } else {
      const reader = new FileReader()
      reader.onload = (event) => {
        const text = event.target?.result as string
        setExtractText(text)
        toast.success(`Loaded file: ${file.name}`)
        
        if (isPro) {
          runProAiThinkingPipeline(text)
        } else {
          setTimeout(() => {
            handleParseExtract(text)
          }, 100)
        }
      }
      reader.onerror = () => {
        toast.error("Error reading text file.")
      }
      reader.readAsText(file)
    }
  }

  const handleParseExtract = (inputText?: string | React.MouseEvent) => {
    const textToParse = typeof inputText === "string" ? inputText : extractText
    if (!textToParse.trim()) {
      toast.error("Please paste bank statement text first.")
      return
    }

    try {
      // 1. Universal Multi-Bank CSV Parser (Revolut, Wise, N26, Millennium BCP, ActivoBank, Santander, Chase, etc.)
      const csvResult = parseUniversalCsv(textToParse, (merchant) => matchCategory(merchant, rules, categories))
      if (csvResult && csvResult.transactions.length > 0) {
        setParsedData({
          startDate: csvResult.startDate,
          startBalance: csvResult.initialBalance,
          month: csvResult.month,
          year: csvResult.year,
          transactions: csvResult.transactions,
        })
        toast.success(`Parsed ${csvResult.transactions.length} transactions from bank CSV extract.`)
        return
      }

      // 2. Multi-Line Statement Block Parser (Santander PDF, CaixaBank PDF, Millennium PDF extracts)
      const blockResult = parseMultiLineStatement(textToParse, (merchant) => matchCategory(merchant, rules, categories))
      if (blockResult && blockResult.transactions.length > 0) {
        setParsedData({
          startDate: blockResult.startDate,
          startBalance: blockResult.initialBalance,
          month: blockResult.month,
          year: blockResult.year,
          transactions: blockResult.transactions,
        })
        toast.success(`Parsed ${blockResult.transactions.length} transactions from bank PDF statement.`)
        return
      }

      // 3. Fallback to Standard Single-Line Statement Ingestion with Mathematical Delta Solver
      const txPatternA = /^(\d{2}[-\/]\d{2}(?:[-\/]\d{4})?)(?:\s+\d{2}[-\/]\d{2}(?:[-\/]\d{4})?)?\s+(.+?)\s*([+-]?[\d.]+,\d{2}|\b[+-]?\d+\.\d{2}\b)(?:\s*(?:EUR|[\w$€£]+))?(?:\s+(-?[\d.]+(?:[.,]\d{2})?)(?:\s*(?:EUR|[\w$€£]+))?)?$/
      const balancePattern = /(?:Saldo(?:\s+(?:Inicial|Anterior|Abertura|Transitado|Partida|Anterior\s+em|de\s+Abertura))?|Initial\s+Balance|Opening\s+Balance|Balance\s+Forward|Solde(?:\s+Initial)?|Anfangsbestand)\s*(?:EUR|[\w$€£]+)?\s*[:=]?\s*([+-]?[\d.,]+)/i
      const periodPattern = /(?:PERÍODO DE|PERIOD|PERIODO DE)\s*(\d{4})[-\/]\d{2}[-\/]\d{2}\s*(?:A|TO)\s*(\d{4})[-\/]\d{2}[-\/]\d{2}/i

      const rawLines = textToParse.split("\n")
      const lines: string[] = []
      let currentTxLine = ""

      for (let i = 0; i < rawLines.length; i++) {
        const line = rawLines[i].trim()
        if (!line) continue

        if (/^\d{2}[-\/]\d{2}/.test(line)) {
          if (currentTxLine) {
            lines.push(currentTxLine)
          }
          currentTxLine = line
        } else {
          if (currentTxLine) {
            if (txPatternA.test(currentTxLine)) {
              // Line complete
            } else {
              currentTxLine += " " + line
            }
          } else {
            lines.push(line)
          }
        }
      }
      if (currentTxLine) {
        lines.push(currentTxLine)
      }
      
      let startYear = new Date().getFullYear()
      let endYear = new Date().getFullYear()
      const periodMatch = textToParse.match(periodPattern)
      if (periodMatch) {
        startYear = parseInt(periodMatch[1])
        endYear = parseInt(periodMatch[2])
      }

      let initialBalance = 0
      const balanceMatch = textToParse.match(balancePattern)
      if (balanceMatch) {
        initialBalance = parseFloat(balanceMatch[1].replace(/\./g, "").replace(",", "."))
      }

      let detectedMonth = new Date().getMonth() + 1
      let detectedYear = startYear

      const txList: any[] = []

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim()
        if (!line) continue

        const matchA = line.match(txPatternA)
        if (matchA) {
          const [_, dateStr, merchant, amountStr, balanceStr] = matchA
          let rawAmountVal = parseFloat(amountStr.replace(/\./g, "").replace(",", "."))
          const dateParts = dateStr.split(/[-\/]/)
          const day = parseInt(dateParts[0])
          const month = parseInt(dateParts[1])
          const txYear = dateParts.length === 3 ? parseInt(dateParts[2]) : ((month >= 11) ? startYear : endYear)
          
          detectedMonth = month
          detectedYear = txYear

          let currentLineBalance: number | null = null
          if (balanceStr) {
            const parsedBal = parseFloat(balanceStr.replace(/\./g, "").replace(",", "."))
            if (!isNaN(parsedBal)) {
              currentLineBalance = parsedBal
            }
          }

          const signedAmt = disambiguateSignBySemantics(`${merchant} ${line}`, rawAmountVal)
          const categoryId = matchCategory(merchant, rules, categories)

          txList.push({
            id: `temp-${i}-${Date.now()}`,
            amount: signedAmt,
            merchant: merchant.trim(),
            balance: currentLineBalance,
            date: new Date(Date.UTC(txYear, month - 1, day)).toISOString(),
            raw_text: line,
            isIncome: signedAmt > 0,
            category_id: categoryId,
            checked: true
          })
        }
      }

      if (txList.length === 0) {
        toast.error("Could not parse any transactions. Check statement format.")
        return
      }

      // Run mathematical delta & parity solver
      const reconciled = reconcileParsedTransactions(txList, initialBalance)
      const balanceDate = `${detectedYear}-${String(detectedMonth).padStart(2, '0')}-01`

      setParsedData({
        startDate: balanceDate,
        startBalance: reconciled.initialBalance,
        month: detectedMonth,
        year: detectedYear,
        transactions: reconciled.transactions
      })

      toast.success(`Parsed ${reconciled.transactions.length} transactions successfully across universal statement formats.`)
    } catch (err: any) {
      console.error(err)
      toast.error(`Statement import failed: ${err.message}`)
    }
  }

  const handleAiSmartParse = async () => {
    if (!isPro) {
      toast.error("AI Statement Import is a Veril PRO feature.", {
        description: "Upgrade to PRO to import bank statements automatically.",
      })
      setSettingsActiveTab("pro")
      setSubscriptionOnly(true)
      setSettingsOpen(true)
      return
    }

    if (!extractText.trim()) {
      toast.error("Please paste statement text or upload a file first.")
      return
    }

    runProAiThinkingPipeline(extractText)
  }

  const handleCommitIngestion = async () => {
    if (!parsedData) return
    setIsIngesting(true)
    
    try {
      const selectedTxs = parsedData.transactions.filter(t => t.checked)
      if (selectedTxs.length === 0) {
        toast.error("No transactions selected to import.")
        setIsIngesting(false)
        return
      }

      // 1. Ingest account balance snapshot
      if (parsedData.startBalance > 0) {
        const { error: balError } = await supabase
          .from("account_balance")
          .upsert({
            amount: parsedData.startBalance.toString(),
            date: parsedData.startDate,
            user_id: user?.id
          }, { onConflict: 'user_id,date' })
        
        if (balError) throw balError
      }

      // 2. Calculate and ingest income snapshot (all positive selected items)
      const incomeSum = selectedTxs
        .filter(t => t.amount > 0)
        .reduce((sum, t) => sum + t.amount, 0)
      
      if (incomeSum > 0) {
        const { error: incError } = await supabase
          .from("income")
          .upsert({
            amount: incomeSum,
            month: parsedData.month,
            year: parsedData.year,
            user_id: user?.id
          }, { onConflict: 'user_id,month,year' })
        
        if (incError) throw incError
      }

      // 3. Batch insert transaction records
      const txsToInsert = selectedTxs.map(t => ({
        amount: t.amount.toString(),
        merchant: t.merchant,
        date: t.date,
        source: "Statement Ingestion",
        raw_text: t.raw_text,
        category_id: t.category_id,
        user_id: user?.id
      }))

      for (let i = 0; i < txsToInsert.length; i += 50) {
        const chunk = txsToInsert.slice(i, i + 50)
        const { error: txError } = await supabase
          .from("tracker_expense")
          .insert(chunk)
        
        if (txError) throw txError
      }

      toast.success(`Successfully committed ${selectedTxs.length} transactions to the database!`)
      setExtractText("")
      setParsedData(null)
      refreshData()
    } catch (err: any) {
      console.error(err)
      toast.error(`Failed to save imported transactions: ${err.message}`)
    } finally {
      setIsIngesting(false)
    }
  }

  const openAudit = (id: string) => {
    if (!isPro) {
      toast.error("Transaction details & editing is a Veril PRO feature.", {
        description: "Upgrade to PRO to inspect transaction anomalies and edit record balances.",
      })
      setSettingsActiveTab("pro")
      setSubscriptionOnly(true)
      setSettingsOpen(true)
      return
    }
    setActiveTransactionId(id)
    setAuditPanelOpen(true)
  }

  const handleCategoryChange = async (expenseId: string, categoryId: string) => {
    const catId = categoryId === "none" ? null : parseInt(categoryId)
    
    // Optimistically update list state instantly
    const previousExpenses = [...expenses]
    setExpenses(prev =>
      prev.map(exp =>
        exp.id.toString() === expenseId.toString() ? { ...exp, category_id: catId } : exp
      )
    )
    toast.success("Category updated")

    const { error } = await supabase
      .from("tracker_expense")
      .update({ category_id: catId })
      .eq("id", expenseId)

    if (error) {
      toast.error("Failed to update category")
      setExpenses(previousExpenses)
      console.error(error)
      return
    }
  }

  const handleBulkCategoryChange = async (categoryId: string | null) => {
    if (!categoryId || selectedIds.size === 0) return
    const catId = categoryId === "none" ? null : parseInt(categoryId)
    const idsArray = Array.from(selectedIds)
    
    // Optimistically update lists and clear selection instantly
    const previousExpenses = [...expenses]
    setExpenses(prev =>
      prev.map(exp =>
        selectedIds.has(exp.id.toString()) ? { ...exp, category_id: catId } : exp
      )
    )
    const selectedCopy = new Set(selectedIds)
    setSelectedIds(new Set())
    toast.success("Bulk categories updated")

    const { error } = await supabase
      .from("tracker_expense")
      .update({ category_id: catId })
      .in("id", idsArray)

    if (error) {
      toast.error("Failed to bulk update categories")
      setExpenses(previousExpenses)
      setSelectedIds(selectedCopy)
      console.error(error)
      return
    }
  }

  const handleBulkDelete = async () => {
    if (selectedIds.size === 0) return
    if (!confirm(`Delete ${selectedIds.size} selected transactions?`)) return
    const idsArray = Array.from(selectedIds)
    const previousExpenses = [...expenses]
    const selectedCopy = new Set(selectedIds)

    // Optimistically update state instantly
    setExpenses(prev => prev.filter(exp => !selectedIds.has(exp.id.toString())))
    setSelectedIds(new Set())
    toast.success(`Deleted ${selectedCopy.size} transactions`)

    const { error } = await supabase
      .from("tracker_expense")
      .delete()
      .in("id", idsArray)

    if (error) {
      toast.error("Failed to delete transactions")
      setExpenses(previousExpenses)
      setSelectedIds(selectedCopy)
      console.error(error)
      return
    }
  }

  const handleSaveMerchant = async (expenseId: string, newMerchant: string) => {
    const trimmed = newMerchant.trim()
    const originalExpense = expenses.find(e => e.id.toString() === expenseId.toString())
    if (!trimmed || trimmed === originalExpense?.merchant) {
      setEditingMerchantId(null)
      return
    }

    const previousExpenses = [...expenses]

    // Optimistically update state and close editor instantly
    setExpenses(prev =>
      prev.map(exp => exp.id.toString() === expenseId.toString() ? { ...exp, merchant: trimmed } : exp)
    )
    setEditingMerchantId(null)
    toast.success("Merchant updated")

    const { error } = await supabase
      .from("tracker_expense")
      .update({ merchant: trimmed })
      .eq("id", expenseId)

    if (error) {
      toast.error("Failed to update merchant")
      setExpenses(previousExpenses)
      console.error(error)
      return
    }
  }

  const handleSaveDate = async (expenseId: string, newDateStr: string) => {
    if (!newDateStr) {
      setEditingDateId(null)
      return
    }

    const originalExpense = expenses.find(e => e.id.toString() === expenseId.toString())
    if (!originalExpense) {
      setEditingDateId(null)
      return
    }

    const [year, month, day] = newDateStr.split("-").map(Number)
    if (!year || !month || !day) {
      setEditingDateId(null)
      return
    }

    const dateObj = new Date(originalExpense.date)
    dateObj.setFullYear(year, month - 1, day)
    const formattedIsoDate = dateObj.toISOString()

    const origD = new Date(originalExpense.date)
    const origYyyy = origD.getFullYear()
    const origMm = String(origD.getMonth() + 1).padStart(2, '0')
    const origDd = String(origD.getDate()).padStart(2, '0')
    const origDateStr = `${origYyyy}-${origMm}-${origDd}`

    if (newDateStr === origDateStr) {
      setEditingDateId(null)
      return
    }

    const previousExpenses = [...expenses]

    // Optimistically update state and close editor instantly
    setExpenses(prev =>
      prev.map(exp => exp.id.toString() === expenseId.toString() ? { ...exp, date: formattedIsoDate } : exp)
    )
    setEditingDateId(null)
    toast.success("Transaction date updated")

    const { error } = await supabase
      .from("tracker_expense")
      .update({ date: formattedIsoDate })
      .eq("id", expenseId)

    if (error) {
      toast.error("Failed to update date")
      setExpenses(previousExpenses)
      console.error(error)
      return
    }
  }

  const handleSelectAll = () => {
    const pageIds = paginatedExpenses.map(e => e.id)
    const allSelected = pageIds.length > 0 && pageIds.every(id => selectedIds.has(id))
    if (allSelected) {
      const next = new Set(selectedIds)
      pageIds.forEach(id => next.delete(id))
      setSelectedIds(next)
    } else {
      const next = new Set(selectedIds)
      pageIds.forEach(id => next.add(id))
      setSelectedIds(next)
    }
  }

  const handleSelectAllFiltered = () => {
    const filteredIds = filteredExpenses.map(e => e.id)
    const allFilteredSelected = filteredIds.length > 0 && filteredIds.every(id => selectedIds.has(id))
    if (allFilteredSelected) {
      setSelectedIds(new Set())
    } else {
      setSelectedIds(new Set(filteredIds))
    }
  }

  const handleSelectOne = (id: string) => {
    const next = new Set(selectedIds)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setSelectedIds(next)
  }

  const getLocalCategory = (merchant: string) => {
    const name = merchant.toLowerCase()
    
    if (name.includes("superfaro") || name.includes("galp") || name.includes("repsol") || 
        name.includes("bp") || name.includes("prio") || name.includes("cepsa") || 
        name.includes("gasoleo") || name.includes("combust")) {
      return categories.find(c => c.name === "Gas")
    }

    if (
      name.includes("eupago - inst") || name.includes("eupago- inst") ||
      name.includes("eu pago - inst") || name.includes("eu pago- inst") ||
      name.includes("trf.imed.") || name.includes("trf imed") ||
      name.includes("betclic") || name.includes("betano") || 
      name.includes("keydrop") || name.includes("casino") || 
      name.includes("jogos santa casa")
    ) {
      return categories.find(c => c.name === "Gambling")
    }

    if (name.includes("eupago") || name.includes("eu pago")) {
      return categories.find(c => c.name === "Other")
    }

    if (name.includes("mbway") || name.includes("mb way") || 
        name.startsWith("p/ ") || name.startsWith("de ")) {
      return categories.find(c => c.name === "MB WAY")
    }

    if (name.includes("pingo doce") || name.includes("continente") || name.includes("lidl") || 
        name.includes("auchan") || name.includes("mercadona") || name.includes("mcdonalds") ||
        name.includes("uber eats") || name.includes("bolt food") || name.includes("supermercado") ||
        name.includes("restaurante") || name.includes("padaria") || name.includes("h3") ||
        name.includes("bk ") || name.includes("burger king")) {
      return categories.find(c => c.name === "Food")
    }

    if (name.includes("uber") || name.includes("bolt") || name.includes("cp -") || 
        name.includes("brisa") || name.includes("viva viagem") || name.includes("carris") || 
        name.includes("metro")) {
      return categories.find(c => c.name === "Transport")
    }

    if (name.includes("netflix") || name.includes("spotify") || name.includes("steam") || 
        name.includes("cinema") || name.includes("fnac") || name.includes("paddle.net")) {
      return categories.find(c => c.name === "Entertainment")
    }

    if (name.includes("edp") || name.includes("endesa") || name.includes("meo") || 
        name.includes("vodafone") || name.includes("nos") || name.includes("ikea") ||
        name.includes("leroy merlin")) {
      return categories.find(c => c.name === "Housing")
    }

    if (name.includes("farmacia") || name.includes("cuf") || name.includes("lusiadas") || 
        name.includes("hospital")) {
      return categories.find(c => c.name === "Health")
    }

    return null
  }

  const smartCategorize = async () => {
    if (!isPro) {
      toast.error("AI Cleanse & Categorize is a Veril PRO feature.", {
        description: "Upgrade to PRO to unlock automatic categorization.",
      })
      setSettingsActiveTab("pro")
      setSubscriptionOnly(true)
      setSettingsOpen(true)
      return
    }
    const uncategorized = expenses.filter(e => !e.category_id)
    if (uncategorized.length === 0) {
      toast.info("No uncategorized expenses found")
      return
    }

    const totalCount = uncategorized.length
    const toastId = `veril-categorize-${Date.now()}`
    categorizeAbortRef.current = { aborted: false, controller: null }
    setIsCategorizing(true)

    let rulesCount = 0
    let aiCount = 0
    let processedCount = 0

    const renderProgressToast = (opts: {
      status: "running" | "done" | "stopped" | "rate_limited" | "error"
      subtitle: string
    }) => {
      const pct = Math.min(100, Math.round((processedCount / Math.max(1, totalCount)) * 100))
      const isActive = opts.status === "running"
      toast.custom(
        () => (
          <div className="w-[calc(100vw-32px)] sm:w-[380px] rounded-[var(--radius)] bg-popover text-popover-foreground border border-border shadow-lg px-4 py-3 font-sans space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {isActive ? (
                  <Loader2 className="size-4 animate-spin text-foreground shrink-0" />
                ) : opts.status === "done" ? (
                  <CheckCircle2 className="size-4 text-emerald-500 shrink-0" />
                ) : (
                  <AlertTriangle className="size-4 text-amber-500 shrink-0" />
                )}
                <span className="text-[13px] font-medium leading-tight truncate">
                  {isActive
                    ? "Categorizing transactions..."
                    : opts.status === "done"
                      ? `Done · ${rulesCount + aiCount} categorized`
                      : opts.status === "stopped"
                        ? `Stopped · ${rulesCount + aiCount} saved`
                        : opts.status === "rate_limited"
                          ? `Paused · API limit reached`
                          : "Categorization interrupted"}
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span className="text-xs font-mono font-semibold num-tabular text-muted-foreground">
                  {processedCount}/{totalCount}
                </span>
                {isActive ? (
                  <button
                    type="button"
                    onClick={() => {
                      categorizeAbortRef.current.aborted = true
                      categorizeAbortRef.current.controller?.abort()
                    }}
                    title="Stop categorization"
                    aria-label="Stop categorization"
                    className="h-6 w-6 rounded-md bg-destructive/15 hover:bg-destructive/25 border border-destructive/30 text-destructive flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <Square className="h-2.5 w-2.5 fill-current" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => toast.dismiss(toastId)}
                    aria-label="Dismiss"
                    className="h-6 w-6 rounded-md hover:bg-foreground/[0.06] text-muted-foreground hover:text-foreground flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Real-time progress bar */}
            <div className="h-1.5 w-full rounded-full bg-foreground/[0.08] dark:bg-white/[0.08] overflow-hidden">
              <div
                className={cn(
                  "h-full rounded-full transition-all duration-300 ease-out",
                  opts.status === "done"
                    ? "bg-emerald-500"
                    : opts.status === "stopped" || opts.status === "rate_limited"
                      ? "bg-amber-500"
                      : "bg-foreground"
                )}
                style={{ width: `${Math.max(isActive ? 6 : pct, pct)}%` }}
              />
            </div>

            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span className="truncate">{opts.subtitle}</span>
              <span className="font-mono text-[11px] shrink-0 ml-2">{pct}%</span>
            </div>
          </div>
        ),
        {
          id: toastId,
          duration: isActive ? Infinity : 6000,
          unstyled: true,
        }
      )
    }

    renderProgressToast({ status: "running", subtitle: "Checking local merchant rules..." })

    // 1. Instant local rules pass
    const localUpdates: any[] = []
    const remainingForAI: any[] = []

    uncategorized.forEach(expense => {
      const localCat = getLocalCategory(expense.merchant)
      if (localCat) {
        localUpdates.push({ id: expense.id, category_id: localCat.id })
      } else {
        remainingForAI.push(expense)
      }
    })

    if (localUpdates.length > 0 && !categorizeAbortRef.current.aborted) {
      const { error: localError } = await supabase.from("tracker_expense").upsert(localUpdates)
      if (!localError) {
        setExpenses(prev => prev.map(exp => {
          const update = localUpdates.find(u => u.id === exp.id)
          return update ? { ...exp, category_id: update.category_id } : exp
        }))
        rulesCount = localUpdates.length
        processedCount += localUpdates.length
        renderProgressToast({
          status: "running",
          subtitle: `${rulesCount} matched via rules · queuing ${remainingForAI.length} for AI...`,
        })
      }
    }

    // 2. Free-tier-friendly AI batching (25 per batch keeps RPM low & avoids 18s timeouts)
    const BATCH_SIZE = 25
    const totalBatches = Math.ceil(remainingForAI.length / BATCH_SIZE)
    let finalStatus: "done" | "stopped" | "rate_limited" | "error" = "done"

    for (let b = 0; b < totalBatches; b++) {
      if (categorizeAbortRef.current.aborted) {
        finalStatus = "stopped"
        break
      }

      const batch = remainingForAI.slice(b * BATCH_SIZE, (b + 1) * BATCH_SIZE)
      renderProgressToast({
        status: "running",
        subtitle: `Batch ${b + 1}/${totalBatches} · ${rulesCount} rules · ${aiCount} AI`,
      })

      const controller = new AbortController()
      categorizeAbortRef.current.controller = controller

      try {
        const response = await fetch("/api/categorize", {
          method: "POST",
          headers: getAIHeaders(aiProvider, customApiKey),
          body: JSON.stringify({ expenses: batch, categories }),
          signal: controller.signal,
        })

        if (response.status === 429) {
          finalStatus = "rate_limited"
          break
        }

        if (!response.ok) {
          finalStatus = "error"
          break
        }

        const data = await response.json()
        const updates: { id: string; category_id?: number; merchant?: string }[] = []

        for (let i = 0; i < batch.length; i++) {
          const predictedCategoryName = data.predictions?.[i]
          const cleanedMerchant = data.cleanedMerchants ? data.cleanedMerchants[i] : null
          const category = categories.find(
            c => c.name.toLowerCase() === String(predictedCategoryName || "").toLowerCase()
          )
          if (category || (cleanedMerchant && typeof cleanedMerchant === "string")) {
            const u: { id: string; category_id?: number; merchant?: string } = { id: batch[i].id }
            if (category) u.category_id = category.id
            if (cleanedMerchant && typeof cleanedMerchant === "string") u.merchant = cleanedMerchant
            updates.push(u)
          }
        }

        if (updates.length > 0) {
          await Promise.all(
            updates.map(u => supabase.from("tracker_expense").update(u).eq("id", u.id))
          )
          setExpenses(prev => prev.map(exp => {
            const update = updates.find(u => u.id === exp.id)
            return update ? { ...exp, ...update } : exp
          }))
          aiCount += updates.length
        }

        processedCount += batch.length
        renderProgressToast({
          status: "running",
          subtitle: `${rulesCount} via rules · ${aiCount} via AI`,
        })

        // Gentle pacing between batches for Google Free Tier RPM limits
        if (b < totalBatches - 1 && !categorizeAbortRef.current.aborted) {
          await new Promise(resolve => setTimeout(resolve, 800))
        }
      } catch (err: any) {
        if (err?.name === "AbortError" || categorizeAbortRef.current.aborted) {
          finalStatus = "stopped"
        } else {
          console.error("AI Categorize Batch Error:", err)
          finalStatus = "error"
        }
        break
      }
    }

    categorizeAbortRef.current.controller = null
    setIsCategorizing(false)

    const summarySubtitle =
      finalStatus === "rate_limited"
        ? `${rulesCount} rules · ${aiCount} AI · Free API limit hit, retry shortly`
        : finalStatus === "stopped"
          ? `Kept ${rulesCount} rules + ${aiCount} AI categorized so far`
          : finalStatus === "error"
            ? `${rulesCount} rules · ${aiCount} AI saved before error`
            : `${rulesCount} via local rules · ${aiCount} via Veril AI`

    renderProgressToast({ status: finalStatus, subtitle: summarySubtitle })

    if (rulesCount + aiCount > 0) {
      refreshData()
    }
  }

  const handleBulkAiCleanse = async () => {
    if (!isPro) {
      toast.error("AI Cleanse & Categorize is a Veril PRO feature.", {
        description: "Upgrade to PRO to unlock automatic categorization.",
      })
      setSettingsActiveTab("pro")
      setSubscriptionOnly(true)
      setSettingsOpen(true)
      return
    }
    if (selectedIds.size === 0) return
    const selectedTxs = expenses.filter(e => selectedIds.has(e.id))
    if (selectedTxs.length === 0) return

    setIsCategorizing(true)
    toast.info(`Consulting Veril AI to cleanse & categorize ${selectedTxs.length} selected items...`)

    try {
      const response = await fetch("/api/categorize", {
        method: "POST",
        headers: getAIHeaders(aiProvider, customApiKey),
        body: JSON.stringify({ expenses: selectedTxs, categories })
      })

      if (response.status === 429) {
        toast.error("Veril AI Quota Exceeded. Please try again later.")
      } else if (response.ok) {
        const data = await response.json()
        const updates: { id: string, category_id?: number, merchant?: string }[] = []
        for (let i = 0; i < selectedTxs.length; i++) {
          const predictedCategoryName = data.predictions[i]
          const cleanedMerchant = data.cleanedMerchants ? data.cleanedMerchants[i] : null
          const category = categories.find(c => c.name === predictedCategoryName)
          if (category || (cleanedMerchant && typeof cleanedMerchant === 'string')) {
            const u: { id: string, category_id?: number, merchant?: string } = { id: selectedTxs[i].id }
            if (category) u.category_id = category.id
            if (cleanedMerchant && typeof cleanedMerchant === 'string') u.merchant = cleanedMerchant
            updates.push(u)
          }
        }

        if (updates.length > 0) {
          await Promise.all(
            updates.map(u => supabase.from("tracker_expense").update(u).eq("id", u.id))
          )
          setExpenses(prev => prev.map(exp => {
            const update = updates.find(u => u.id === exp.id)
            return update ? { ...exp, ...update } : exp
          }))
          toast.success(`Veril AI cleansed & categorized ${updates.length} transactions!`)
          setSelectedIds(new Set())
          refreshData()
        } else {
          toast.info("No new updates generated for selected items.")
        }
      } else {
        toast.error("AI cleansing failed")
      }
    } catch (err) {
      console.error("AI Error:", err)
      toast.error("Failed to connect to AI service")
    } finally {
      setIsCategorizing(false)
    }
  }

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newRuleKeyword || !newRuleCategoryId) return

    const { data, error } = await supabase
      .from("merchant_rules")
      .insert({ keyword: newRuleKeyword, category_id: newRuleCategoryId })
      .select()

    if (error) {
      toast.error("Failed to add rule")
      console.error(error)
      return
    }

    if (data) {
      setRules([...rules, data[0]])
      setNewRuleKeyword("")
      setNewRuleCategoryId("")
      toast.success("Rule added")
    }
  }

  const commitDeleteExpenseNow = useCallback(async (expense: Expense, index: number) => {
    const { error } = await supabase
      .from("tracker_expense")
      .delete()
      .eq("id", expense.id)

    if (error) {
      toast.error("Failed to delete transaction")
      setExpenses((prev) => {
        if (prev.some((e) => String(e.id) === String(expense.id))) return prev
        const next = [...prev]
        next.splice(Math.min(index, next.length), 0, expense)
        return next
      })
    } else {
      refreshData()
    }
  }, [refreshData])

  useEffect(() => {
    return () => {
      if (undoTimerRef.current) {
        window.clearTimeout(undoTimerRef.current)
        undoTimerRef.current = null
      }
      if (pendingUndoRef.current) {
        const { expense, index } = pendingUndoRef.current
        pendingUndoRef.current = null
        void commitDeleteExpenseNow(expense, index)
      }
    }
  }, [commitDeleteExpenseNow])

  const handleDeleteRule = (id: string) => {
    setDeleteTarget({ id, type: "rule" })
    setDeleteConfirmOpen(true)
  }

  const handleDeleteExpense = (id: string) => {
    // Flush any previous pending delete immediately so nothing is lost
    if (undoTimerRef.current) {
      window.clearTimeout(undoTimerRef.current)
      undoTimerRef.current = null
    }
    if (pendingUndoRef.current) {
      const prevPending = pendingUndoRef.current
      pendingUndoRef.current = null
      void commitDeleteExpenseNow(prevPending.expense, prevPending.index)
    }

    const idx = expenses.findIndex((exp) => exp.id.toString() === id.toString())
    if (idx === -1) return
    const targetExpense = expenses[idx]

    // Optimistically remove immediately & show Undo Pill
    setExpenses((prev) => prev.filter((exp) => exp.id.toString() !== id.toString()))
    pendingUndoRef.current = { expense: targetExpense, index: idx }
    setPendingUndoDelete({ expense: targetExpense, index: idx, key: Date.now() })

    try {
      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        navigator.vibrate(10)
      }
    } catch {}

    undoTimerRef.current = window.setTimeout(() => {
      undoTimerRef.current = null
      const pending = pendingUndoRef.current
      pendingUndoRef.current = null
      setPendingUndoDelete(null)
      if (pending) {
        void commitDeleteExpenseNow(pending.expense, pending.index)
      }
    }, 4500)
  }

  const handleUndoDelete = () => {
    if (undoTimerRef.current) {
      window.clearTimeout(undoTimerRef.current)
      undoTimerRef.current = null
    }
    const pending = pendingUndoRef.current
    pendingUndoRef.current = null
    setPendingUndoDelete(null)
    if (!pending) return

    setExpenses((prev) => {
      if (prev.some((e) => String(e.id) === String(pending.expense.id))) return prev
      const next = [...prev]
      next.splice(Math.min(pending.index, next.length), 0, pending.expense)
      return next
    })
    toast.success("Transaction restored")
  }

  const handleToggleAnomaly = async (id: string, currentStatus?: boolean) => {
    const newStatus = !currentStatus

    // Optimistically update local list state
    const previousExpenses = [...expenses]
    setExpenses(prev =>
      prev.map(exp => 
        exp.id.toString() === id.toString() 
          ? { ...exp, is_anomaly: newStatus } 
          : exp
      )
    )

    toast.success(newStatus ? "Flagged as anomaly (excluded from burn rate)" : "Removed anomaly flag")

    const { error } = await supabase
      .from("tracker_expense")
      .update({ is_anomaly: newStatus })
      .eq("id", id)

    if (error) {
      toast.error("Failed to update transaction status")
      setExpenses(previousExpenses)
      return
    }

    refreshData()
  }

  const executeDelete = async () => {
    if (!deleteTarget) return
    const { id, type } = deleteTarget
    setDeleteConfirmOpen(false)
    setDeleteTarget(null)

    if (type === "rule") {
      const previousRules = [...rules]
      setRules(rules.filter(r => Number(r.id) !== Number(id)))
      toast.success("Rule deleted")

      const { error } = await supabase
        .from("merchant_rules")
        .delete()
        .eq("id", id)

      if (error) {
        toast.error("Failed to delete rule")
        setRules(previousRules)
        return
      }
    } else {
      const previousExpenses = [...expenses]
      setExpenses(prev => prev.filter(exp => exp.id.toString() !== id.toString()))
      toast.success("Transaction deleted")

      const { error } = await supabase
        .from("tracker_expense")
        .delete()
        .eq("id", id)

      if (error) {
        toast.error("Failed to delete transaction")
        setExpenses(previousExpenses)
        return
      }
    }
  }

  const handleAddManualExpense = async (entry: {
    amount: number
    merchant: string
    date: string
    category_id: number | null
    wallet_id?: string | null
    wallet_name?: string
  }) => {
    // Today's entry keeps the time: a bare date means midnight, which falls before
    // a card or balance set earlier today and would not count against it.
    const now = new Date().toISOString()
    if (entry.date === now.split("T")[0]) entry = { ...entry, date: now }
    // Cards have their own list, so this one does not show in the main ledger
    if (entry.wallet_id) {
      const { error } = await supabase.from("tracker_expense").insert({
        amount: entry.amount.toString(),
        merchant: entry.merchant,
        date: entry.date,
        source: "Manual UI Ingest",
        raw_text: `Manual Entry: ${entry.merchant} [${entry.date.split("T")[0]}]`,
        category_id: entry.category_id,
        wallet_id: entry.wallet_id,
      })
      if (error) toast.error(`Manual insert failure: ${error.message}`)
      else toast.success(`Added to ${entry.wallet_name}.`)
      return
    }
    const tempId = `temp-${Date.now()}`
    
    const newTx: Expense = {
      id: tempId,
      amount: entry.amount,
      merchant: entry.merchant,
      date: entry.date,
      source: "Manual UI Ingest",
      raw_text: `Manual Entry: ${entry.merchant} [${entry.date.split("T")[0]}]`,
      category_id: entry.category_id
    }

    // Optimistically update list state and show immediate feedback
    setExpenses(prev => [newTx, ...prev])
    toast.success("Transaction committed successfully.")

    try {
      const { data, error } = await supabase
        .from("tracker_expense")
        .insert({
          amount: entry.amount.toString(),
          merchant: entry.merchant,
          date: entry.date,
          source: "Manual UI Ingest",
          raw_text: `Manual Entry: ${entry.merchant} [${entry.date.split("T")[0]}]`,
          category_id: entry.category_id
        })
        .select()

      if (error) throw error

      if (data && data[0]) {
        // Swap temp state item with the resolved DB response data item
        setExpenses(prev => prev.map(exp => exp.id.toString() === tempId.toString() ? (data[0] as Expense) : exp))
      }
    } catch (err: any) {
      console.error(err)
      toast.error(`Manual insert failure: ${err.message}`)
      setExpenses(prev => prev.filter(exp => exp.id.toString() !== tempId.toString()))
    }
  }

  return (
    <>
      <OfflineSyncBanner />
      <motion.div
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
        className="mx-auto max-w-[1500px] p-3.5 md:p-6 space-y-4 md:space-y-6 pb-36 md:pb-8 w-full"
      >
        {/* 1. Header */}
        <header className="flex flex-col md:flex-row md:items-center justify-between gap-3 md:gap-5 border-b border-foreground/10 pb-3.5 md:pb-5 relative">
          <div className="space-y-3">
            <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold tracking-tighter uppercase leading-none break-words">
              Ledger
            </h1>
          </div>
          
          <AddTransactionDrawer
            isOpen={isAddOpen}
            onClose={() => setIsAddOpen(false)}
            onAddExpense={handleAddManualExpense}
            categories={categories}
            currencySymbol={currencySymbol}
          />

          <ReceiptScannerDrawer
            isOpen={isCameraReceiptOpen}
            onClose={() => setIsCameraReceiptOpen(false)}
            onSuccess={(newTxs) => setExpenses(prev => [...newTxs, ...prev])}
          />

          <div className="hidden sm:flex items-center gap-3 w-auto">
              <Button
                onClick={() => setIsAddOpen(true)}
                className="inline-flex rounded-[8px] px-5 font-mono text-[10px] uppercase tracking-widest h-10 border border-border bg-card hover:bg-secondary items-center justify-center cursor-pointer select-none transition-all whitespace-nowrap outline-none"
              >
                <Plus className="mr-2 h-4 w-4" /> Add Entry
              </Button>

             <MagneticButton 
               onClick={smartCategorize} 
               disabled={isCategorizing}
               variant="none"
               className="hidden md:flex bg-foreground text-background hover:bg-foreground/80 border border-transparent font-mono text-[10px] uppercase tracking-widest px-4 py-2 items-center justify-center rounded-[8px] h-10"
               strength={0.2}
             >
               {isCategorizing ? (
                 "Categorizing..."
               ) : (
                 <>
                   <Wand2 className="h-3.5 w-3.5 mr-2 shrink-0" />
                   Auto-Categorize
                 </>
               )}
             </MagneticButton>
           </div>
        </header>

        {/* Unnamed Bank Transaction Resolver & Push Alert Banner */}
        <UnnamedTransactionResolver 
          expenses={expenses} 
          categories={categories} 
          onTransactionUpdated={handleResolverTxUpdated}
        />

        {/* Compact Executive Ledger Summary Bento (1+2 on mobile so transactions sit above the fold) */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-5">
          <Tilt rotationFactor={6} className="col-span-2 sm:col-span-1 p-4 sm:p-6 space-y-1.5 relative group overflow-hidden flex flex-col justify-between glow-card">
            <span className="technical-label text-[9px] border-b border-dotted border-muted-foreground/30 w-fit z-10">Total Ledger Entries</span>
            <div className="text-2xl sm:text-4xl font-mono font-bold tracking-tighter z-10 num-tabular">
              {summaryStats.total.toLocaleString("en-GB")} <span className="text-[10px] font-normal text-muted-foreground">ENTRIES</span>
            </div>
            <ClippedCircle circleClassName="bg-foreground/5" circleSize={400} />
          </Tilt>
          <Tilt rotationFactor={6} className="p-4 sm:p-6 space-y-1.5 relative group overflow-hidden flex flex-col justify-between glow-card">
            <span className="technical-label text-[9px] border-b border-dotted border-muted-foreground/30 w-fit z-10">Total Inflow</span>
            <div className="z-10">
              <PrivacyValue>
                <CurrencyFigure amount={summaryStats.inflow} symbol={currencySymbol} size="lg" className="text-emerald-500" />
              </PrivacyValue>
            </div>
            <ClippedCircle circleClassName="bg-foreground/5" circleSize={400} />
          </Tilt>
          <Tilt rotationFactor={6} className="p-4 sm:p-6 space-y-1.5 relative group overflow-hidden flex flex-col justify-between glow-card">
            <span className="technical-label text-[9px] border-b border-dotted border-muted-foreground/30 w-fit z-10">Total Outflow</span>
            <div className="z-10">
              <PrivacyValue>
                <CurrencyFigure amount={summaryStats.outflow} symbol={currencySymbol} size="lg" className="text-foreground" />
              </PrivacyValue>
            </div>
            <ClippedCircle circleClassName="bg-foreground/5" circleSize={400} />
          </Tilt>
        </div>

        <div className="space-y-4">
          <div className="w-full min-w-0">
            <SegmentedControl
              layoutId="ledgerMainTab"
              value={activeTab}
              onChange={handleSelectTab}
              className="w-full grid grid-cols-3"
              options={[
                { value: "history", label: "History" },
                { value: "rules", label: rules.length > 0 ? `Rules (${rules.length})` : "Rules" },
                { value: "ingest", label: "Ingest" },
              ]}
            />
          </div>

          <div className={activeTab === "history" ? "space-y-4" : "hidden"}>
            {/* Floating Glassmorphism Bulk Action Dock (Cleanly clears 70px Floating Nav Dock) */}
            {selectedIds.size > 0 && (
              <div className="fixed bottom-[calc(4.75rem+max(0.5rem,env(safe-area-inset-bottom,0px)))] md:bottom-0 left-3 right-3 md:left-0 md:right-0 z-[99995] rounded-xl md:rounded-none bg-card/98 dark:bg-[#101015]/98 backdrop-blur-xl border border-border dark:border-white/[0.1] md:border-x-0 md:border-b-0 shadow-[0_-12px_40px_rgba(0,0,0,0.55)] px-3 py-2 sm:px-6 animate-in fade-in slide-in-from-bottom-4 duration-200">
                <div className="mx-auto max-w-[1500px] flex items-center justify-between gap-1.5 sm:gap-3">
                  
                  {/* Left: Selection Count & Filtered Select Box */}
                  <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={handleSelectAllFiltered}
                      className={cn(
                        "h-4 w-4 sm:h-5 sm:w-5 border flex items-center justify-center transition-all cursor-pointer rounded-[5px] shrink-0",
                        filteredExpenses.length > 0 && filteredExpenses.every(e => selectedIds.has(e.id))
                          ? "bg-foreground border-foreground text-background shadow-sm"
                          : "border-border/80 bg-card/40 hover:border-foreground/50 text-transparent"
                      )}
                      title="Toggle select all matching active filter"
                    >
                      <Check className="h-3 w-3 stroke-[3]" />
                    </button>

                    <div className="flex items-center gap-1.5 font-mono text-xs">
                      <span className="bg-foreground text-background px-1.5 py-0.5 rounded-[5px] font-bold text-[11px] sm:text-xs">{selectedIds.size}</span>
                      <span className="text-muted-foreground uppercase tracking-wider text-[10px] sm:text-[11px] hidden sm:inline">Selected</span>

                      {filteredExpenses.length > 0 && (
                        <Select
                          value={
                            filteredExpenses.every(e => selectedIds.has(e.id))
                              ? "all_filtered"
                              : paginatedExpenses.every(e => selectedIds.has(e.id))
                              ? "current_page"
                              : "custom"
                          }
                          onValueChange={(val: string | null) => {
                            if (val === "all_filtered") {
                              setSelectedIds(new Set(filteredExpenses.map(e => e.id)))
                            } else if (val === "current_page") {
                              setSelectedIds(new Set(paginatedExpenses.map(e => e.id)))
                            } else if (val === "none") {
                              setSelectedIds(new Set())
                            }
                          }}
                        >
                          <SelectTrigger className="h-7 text-[10px] cursor-pointer px-2 w-[90px] xs:w-[110px] sm:w-[160px]">
                            <SelectValue placeholder="Scope..." />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all_filtered">
                              All {filteredExpenses.length} Filtered
                            </SelectItem>
                            <SelectItem value="current_page">
                              Current Page ({paginatedExpenses.length})
                            </SelectItem>
                            <SelectItem value="none">
                              Clear Selection
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      )}
                    </div>
                  </div>

                  {/* Right: Actions (AI Cleanse, Categorize Dropdown, Delete, Close) */}
                  <div className="flex items-center gap-1 sm:gap-2 justify-end shrink-0">
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 sm:h-8 rounded-[7px] text-[11px] sm:text-xs font-mono text-foreground hover:bg-secondary transition-colors cursor-pointer px-2 sm:px-3 shrink-0 border border-border/60"
                      onClick={handleBulkAiCleanse}
                      disabled={isCategorizing}
                      title="AI Cleanse & Categorize selected"
                    >
                      <Wand2 className="h-3.5 w-3.5 sm:mr-1.5 shrink-0" />
                      <span className="hidden sm:inline">Auto-Categorize</span>
                    </Button>

                    <Select onValueChange={(val: string | null) => {
                      handleBulkCategoryChange(val)
                    }}>
                      <SelectTrigger className="w-[100px] sm:w-[170px] h-7 sm:h-8 text-[10px] sm:text-xs cursor-pointer px-2">
                        <SelectValue placeholder="Categorize..." />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Uncategorized</SelectItem>
                        {categories.map((cat) => (
                          <SelectItem key={cat.id} value={cat.id.toString()}>
                            <div className="flex items-center gap-2">
                              <div className="h-2 w-2 rounded-full" style={{ backgroundColor: cat.color }} />
                              {cat.name}
                            </div>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 sm:h-8 rounded-[7px] text-xs font-mono text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer px-2 sm:px-3 shrink-0"
                      onClick={handleBulkDelete}
                      title="Delete selected"
                    >
                      <Trash2 className="h-3.5 w-3.5 sm:mr-1" />
                      <span className="hidden sm:inline">Delete</span>
                    </Button>

                    <div className="h-4 w-px bg-border hidden sm:block" />

                    <Button
                      size="icon-xs"
                      variant="ghost"
                      className="h-7 w-7 text-muted-foreground hover:text-foreground cursor-pointer shrink-0"
                      onClick={() => setSelectedIds(new Set())}
                      title="Clear selection"
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </div>
            )}
            <Card className="rounded-[10px] surface-instrument">
              <CardHeader className="flex flex-row items-center justify-between pb-3.5 border-b border-border/40 gap-2 flex-wrap sm:flex-nowrap">
                <CardTitle className="text-base sm:text-lg font-mono tracking-tight flex items-center gap-2 shrink-0">
                  Transactions
                </CardTitle>
                <div className="flex flex-wrap items-center justify-end gap-1.5 sm:gap-2 shrink-0 max-w-full">
                  {hasActiveFilters && (
                    <Button
                      variant="ghost"
                      onClick={handleResetFilters}
                      aria-label="Clear active filters"
                      className="h-9 text-[9px] uppercase font-mono tracking-wider text-amber-400 hover:text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 rounded-[8px] border border-amber-500/30 px-2.5 sm:px-3 cursor-pointer shrink-0 flex items-center gap-1"
                      title="Reset active filters"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Clear</span>
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    onClick={smartCategorize}
                    disabled={isCategorizing}
                    aria-label="AI Cleanse and categorize"
                    className="md:hidden h-9 text-[9px] uppercase font-mono tracking-wider border border-border hover:bg-secondary/30 text-foreground rounded-[8px] px-2.5 cursor-pointer flex items-center gap-1.5 transition-all select-none shrink-0"
                  >
                    <Wand2 className="h-3.5 w-3.5 shrink-0" />
                    <span>{isCategorizing ? "Categorizing..." : "Categorize"}</span>
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={() => setIsFiltersVisible(!isFiltersVisible)}
                    aria-label="Toggle filters"
                    className={cn(
                      "h-9 text-[9px] uppercase font-mono tracking-wider rounded-[8px] border px-2.5 sm:px-3 cursor-pointer flex items-center gap-1.5 transition-all select-none shrink-0",
                      isFiltersVisible 
                        ? "border-foreground bg-secondary/35 text-foreground" 
                        : "border-border hover:bg-secondary/20 text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <Filter className="h-3.5 w-3.5" />
                    <span className="hidden xs:inline">Filters {isFiltersVisible ? "[Close]" : "[Open]"}</span>
                  </Button>
                </div>
              </CardHeader>
              
              {/* Clean, minimalist and hideable filter panel */}
              {isFiltersVisible && (
                <div className="p-4 sm:p-6 bg-secondary/15 border-b border-border space-y-4 animate-in fade-in slide-in-from-top-4 duration-200">
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 font-mono text-[10px] uppercase">
                    {/* Search Matcher */}
                    <div className="space-y-1.5">
                      <label htmlFor="filter-search" className="text-muted-foreground font-bold tracking-wider">Search Matcher</label>
                      <div className="relative">
                        <Input
                          id="filter-search"
                          placeholder="E.g. Uber, Lidl..."
                          value={filterSearch}
                          onChange={(e) => setFilterSearch(e.target.value)}
                          className="h-9 rounded-[8px] pl-8 text-[11px] placeholder:opacity-50"
                        />
                        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground/60" />
                      </div>
                    </div>

                    {/* Category */}
                    <div className="space-y-1.5">
                      <label className="text-muted-foreground font-bold tracking-wider">Category</label>
                      <Select 
                        value={filterCategory} 
                        onValueChange={(val) => setFilterCategory(val || "ALL")}
                      >
                        <SelectTrigger className="w-full h-9 px-3">
                          {(() => {
                            if (filterCategory === "ALL") return <span>All Categories</span>
                            if (filterCategory === "UNCATEGORIZED") return <span>Uncategorized</span>
                            const cat = categoryById.get(String(filterCategory))
                            if (!cat) return <span>All Categories</span>
                            return (
                              <div className="flex items-center gap-2 overflow-hidden">
                                <div className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: cat.color }} />
                                <span className="truncate">{cat.name}</span>
                              </div>
                            )
                          })()}
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="ALL">All Categories</SelectItem>
                          <SelectItem value="UNCATEGORIZED">Uncategorized</SelectItem>
                          {categories.map((cat) => (
                            <SelectItem key={cat.id} value={cat.id.toString()}>
                              <div className="flex items-center gap-2">
                                <div className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: cat.color }} />
                                <span>{cat.name}</span>
                              </div>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    {/* Record Type */}
                    <div className="space-y-1.5">
                      <label htmlFor="filter-type" className="text-muted-foreground font-bold tracking-wider">Record Type</label>
                      <div className="relative">
                        <Select value={filterType} onValueChange={(val) => val && setFilterType(String(val) as any)}>
                          <SelectTrigger id="filter-type" className="w-full h-9 px-3">
                            <SelectValue>{({ "all": "All Types", "inflow": "Inflow (Credits)", "outflow": "Outflow (Debits)" } as Record<string, string>)[filterType] ?? filterType}</SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all">All Types</SelectItem>
                            <SelectItem value="inflow">Inflow (Credits)</SelectItem>
                            <SelectItem value="outflow">Outflow (Debits)</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    {/* Source */}
                    <div className="space-y-1.5">
                      <label htmlFor="filter-source" className="text-muted-foreground font-bold tracking-wider">Source</label>
                      <div className="relative">
                        <Select value={filterSource} onValueChange={(val) => val && setFilterSource(String(val))}>
                          <SelectTrigger id="filter-source" className="w-full h-9 px-3">
                            <SelectValue>{({ "ALL": "All Sources" } as Record<string, string>)[filterSource] ?? filterSource}</SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="ALL">All Sources</SelectItem>
                            {uniqueSources.map(src => (
                            <SelectItem key={src} value={src}>{src}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 font-mono text-[10px] uppercase">
                    {/* Date Preset */}
                    <div className="space-y-1.5">
                      <label htmlFor="filter-preset" className="text-muted-foreground font-bold tracking-wider">Temporal Window</label>
                      <div className="relative">
                        <Select value={filterDatePreset} onValueChange={(val) => val && setFilterDatePreset(String(val))}>
                          <SelectTrigger id="filter-preset" className="w-full h-9 px-3">
                            <SelectValue>{({ "all": "All Time", "cycle": "Paycheck Cycle", "30days": "Last 30 Days", "90days": "Last 90 Days", "ytd": "Year to Date (YTD)", "custom": "Custom Range" } as Record<string, string>)[filterDatePreset] ?? filterDatePreset}</SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all">All Time</SelectItem>
                            {cycles && cycles.length > 0 && <SelectItem value="cycle">Paycheck Cycle</SelectItem>}
                            <SelectItem value="30days">Last 30 Days</SelectItem>
                            <SelectItem value="90days">Last 90 Days</SelectItem>
                            <SelectItem value="ytd">Year to Date (YTD)</SelectItem>
                            <SelectItem value="custom">Custom Range</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    {/* Custom Range start and end dates */}
                    {filterDatePreset === "custom" ? (
                      <>
                        <div className="space-y-1.5">
                          <label htmlFor="filter-start-date" className="text-muted-foreground font-bold tracking-wider">Start Date</label>
                          <Input
                            id="filter-start-date"
                            type="date"
                            value={filterStartDate}
                            onChange={(e) => setFilterStartDate(e.target.value)}
                            className="h-9 rounded-[8px] text-[11px]"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label htmlFor="filter-end-date" className="text-muted-foreground font-bold tracking-wider">End Date</label>
                          <Input
                            id="filter-end-date"
                            type="date"
                            value={filterEndDate}
                            onChange={(e) => setFilterEndDate(e.target.value)}
                            className="h-9 rounded-[8px] text-[11px]"
                          />
                        </div>
                      </>
                    ) : (
                      <>
                        {/* Min Amount */}
                        <div className="space-y-1.5">
                          <label htmlFor="filter-min-amount" className="text-muted-foreground font-bold tracking-wider">Min Absolute Amount</label>
                          <Input
                            id="filter-min-amount"
                            type="number"
                            placeholder={currencySymbol}
                            value={filterMinAmount}
                            onChange={(e) => setFilterMinAmount(e.target.value)}
                            className="h-9 rounded-[8px] text-[11px]"
                          />
                        </div>
                        {/* Max Amount */}
                        <div className="space-y-1.5">
                          <label htmlFor="filter-max-amount" className="text-muted-foreground font-bold tracking-wider">Max Absolute Amount</label>
                          <Input
                            id="filter-max-amount"
                            type="number"
                            placeholder={currencySymbol}
                            value={filterMaxAmount}
                            onChange={(e) => setFilterMaxAmount(e.target.value)}
                            className="h-9 rounded-[8px] text-[11px]"
                          />
                        </div>
                        {/* Empty spacer grid col to maintain layout */}
                        <div className="hidden md:block" />
                      </>
                    )}
                  </div>
                </div>
              )}
              <CardContent className="p-0 sm:p-6">
                {/* Desktop View: Table (mounted only on desktop viewports to cut mobile DOM in half) */}
                {isDesktopViewport && (
                <div className="hidden md:block overflow-x-auto w-full">
                  <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-[40px] pl-3 sm:pl-4">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            handleSelectAll()
                          }}
                          className={cn(
                            "h-5 w-5 sm:h-4 sm:w-4 border flex items-center justify-center transition-all cursor-pointer",
                            paginatedExpenses.length > 0 && paginatedExpenses.every(e => selectedIds.has(e.id))
                              ? "bg-foreground border-foreground text-background shadow-sm"
                              : "border-border/80 bg-card/40 hover:border-foreground/50 text-transparent"
                          )}
                          title="Select all on page"
                        >
                          <Check className="h-3.5 w-3.5 sm:h-3 sm:w-3 stroke-[3]" />
                        </button>
                      </TableHead>
                      <TableHead className="w-[60px] sm:w-[100px] px-1 sm:px-2">Date</TableHead>
                      <TableHead className="px-1 sm:px-2">Merchant</TableHead>
                      <TableHead className="w-[105px] sm:min-w-[110px] px-1 sm:px-2">Category</TableHead>
                      <TableHead className="min-w-[80px] hidden md:table-cell">Source</TableHead>
                      <TableHead className="text-right px-1 sm:px-2">Amount</TableHead>
                      <TableHead className="w-[40px] md:w-[50px] hidden md:table-cell"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {paginatedExpenses.map((expense) => (
                      <TableRow 
                        key={expense.id} 
                        onClick={() => openAudit(expense.id)}
                        className={cn("cursor-pointer group", selectedIds.has(expense.id) && "bg-secondary/40")}
                      >
                        <TableCell className="pl-3 sm:pl-4 py-2.5 sm:py-2" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              handleSelectOne(expense.id)
                            }}
                            className={cn(
                              "h-5 w-5 sm:h-4 sm:w-4 border flex items-center justify-center transition-all cursor-pointer",
                              selectedIds.has(expense.id)
                                ? "bg-foreground border-foreground text-background shadow-sm"
                                : "border-border/80 bg-card/40 hover:border-foreground/50 text-transparent"
                            )}
                          >
                            <Check className="h-3.5 w-3.5 sm:h-3 sm:w-3 stroke-[3]" />
                          </button>
                        </TableCell>
                        <TableCell className="text-[9px] sm:text-[10px] md:text-xs text-muted-foreground group-hover:text-foreground px-1 sm:px-2 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                          {editingDateId === expense.id ? (
                            <Input
                              type="date"
                              value={editingDateValue}
                              onChange={(e) => setEditingDateValue(e.target.value)}
                              onBlur={() => handleSaveDate(expense.id, editingDateValue)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") handleSaveDate(expense.id, editingDateValue)
                                if (e.key === "Escape") setEditingDateId(null)
                              }}
                              className="h-7 sm:h-6 text-[10px] font-mono bg-background border-foreground/50 px-1.5 py-0 rounded-[6px] w-28 sm:w-32 shadow-sm focus-visible:ring-1 focus-visible:ring-foreground"
                              autoFocus
                            />
                          ) : (
                            <div 
                              onClick={() => {
                                setEditingDateId(expense.id)
                                const d = new Date(expense.date)
                                const yyyy = d.getFullYear()
                                const mm = String(d.getMonth() + 1).padStart(2, '0')
                                const dd = String(d.getDate()).padStart(2, '0')
                                setEditingDateValue(`${yyyy}-${mm}-${dd}`)
                              }}
                              className="flex items-center gap-1 group/date cursor-pointer w-fit py-0.5 px-1 -ml-1 rounded hover:bg-secondary/60 transition-colors"
                              title="Click to edit date inline"
                            >
                              <span>
                                {new Date(expense.date).toLocaleDateString("en-GB", {
                                  day: "2-digit",
                                  month: "short",
                                  year: "numeric"
                                })}
                              </span>
                              <Edit2 className="h-2.5 w-2.5 text-muted-foreground opacity-60 sm:opacity-0 sm:group-hover/date:opacity-100 transition-opacity flex-shrink-0" />
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="font-medium text-[11px] sm:text-xs md:text-sm max-w-[90px] sm:max-w-none truncate px-1 sm:px-2" onClick={(e) => e.stopPropagation()}>
                          {editingMerchantId === expense.id ? (
                            <Input
                              value={editingMerchantValue}
                              onChange={(e) => setEditingMerchantValue(e.target.value)}
                              onBlur={() => handleSaveMerchant(expense.id, editingMerchantValue)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") handleSaveMerchant(expense.id, editingMerchantValue)
                                if (e.key === "Escape") setEditingMerchantId(null)
                              }}
                              className="h-7 sm:h-6 text-xs font-mono bg-background border-foreground/50 px-1.5 py-0 rounded-[6px] w-full shadow-sm focus-visible:ring-1 focus-visible:ring-foreground"
                              autoFocus
                            />
                          ) : (
                            <div 
                              onClick={() => {
                                setEditingMerchantId(expense.id)
                                setEditingMerchantValue(expense.merchant || "")
                              }}
                              className="flex items-center gap-2.5 group/merch cursor-pointer w-fit py-1 sm:py-0.5 px-1 -ml-1 rounded hover:bg-secondary/60 transition-colors"
                              title="Click to rename merchant inline"
                            >
                              <MerchantTile
                                merchant={expense.merchant}
                                categoryColor={expense.category_id ? categoryById.get(String(expense.category_id))?.color : undefined}
                                isIncome={parseFloat(expense.amount.toString()) > 0}
                                size="sm"
                              />
                              <span className="truncate font-medium text-foreground">{enrichMerchant(expense.merchant).displayName}</span>
                              <Edit2 className="h-3 w-3 sm:h-2.5 sm:w-2.5 text-muted-foreground opacity-60 sm:opacity-0 sm:group-hover/merch:opacity-100 transition-opacity flex-shrink-0" />
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="p-1 sm:p-2" onClick={(e) => e.stopPropagation()}>
                          {(() => {
                            const cat = expense.category_id ? categoryById.get(String(expense.category_id)) : undefined
                            return (
                              <button
                                type="button"
                                onClick={() => setCategoryPickerTarget({
                                  id: expense.id.toString(),
                                  currentCategoryId: expense.category_id ?? null,
                                  merchant: enrichMerchant(expense.merchant).displayName,
                                })}
                                className="w-full min-w-0 max-w-[105px] sm:max-w-none sm:w-[130px] md:w-[160px] h-7 sm:h-8 text-[9px] md:text-xs px-2 rounded-[7px] border border-border dark:border-white/[0.08] bg-foreground/[0.025] dark:bg-white/[0.025] hover:bg-foreground/[0.06] dark:hover:bg-white/[0.06] hover:border-foreground/25 dark:hover:border-white/[0.16] transition-colors flex items-center justify-between gap-1.5 cursor-pointer font-mono"
                              >
                                {cat ? (
                                  <span className="flex items-center gap-1.5 min-w-0">
                                    <span className="h-1.5 w-1.5 rounded-full shrink-0" style={{ backgroundColor: cat.color }} />
                                    <span className="truncate uppercase text-foreground">{cat.name}</span>
                                  </span>
                                ) : (
                                  <span className="truncate text-muted-foreground">No category</span>
                                )}
                                <ChevronDown className="h-3 w-3 text-muted-foreground/70 shrink-0" />
                              </button>
                            )
                          })()}
                        </TableCell>
                        <TableCell className="text-[10px] md:text-xs hidden md:table-cell">
                          <GlowingBadge variant="neutral" pulse={false} dot={false} className="text-[9px] md:text-[10px] uppercase tracking-wider">
                            {expense.source || "Direct"}
                          </GlowingBadge>
                        </TableCell>
                        <TableCell className="text-right font-mono font-bold text-[11px] sm:text-xs md:text-sm px-1 sm:px-2">
                          <PrivacyValue>
                            {parseFloat(expense.amount.toString()) > 0 ? "+" : ""}
                            {currencySymbol}{Math.abs(parseFloat(expense.amount.toString())).toFixed(2)}
                          </PrivacyValue>
                        </TableCell>
                        <TableCell className="hidden md:table-cell" onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center gap-1">
                            <Button 
                              variant="ghost" 
                              size="icon" 
                              className={cn(
                                "h-8 w-8 transition-colors md:opacity-0 group-hover:opacity-100 cursor-pointer",
                                expense.is_anomaly 
                                  ? "text-amber-500 hover:text-amber-600 bg-amber-500/5 border border-amber-500/20" 
                                  : "text-muted-foreground hover:text-amber-500"
                              )}
                              onClick={() => handleToggleAnomaly(expense.id, expense.is_anomaly)}
                              title={expense.is_anomaly ? "Flagged as anomaly (excluded from burn rate)" : "Flag as anomaly"}
                            >
                              <Flame className="h-4 w-4" />
                            </Button>
                            <Button 
                              variant="ghost" 
                              size="icon" 
                              className="h-8 w-8 text-muted-foreground hover:text-destructive transition-colors md:opacity-0 group-hover:opacity-100 cursor-pointer"
                              onClick={() => handleDeleteExpense(expense.id.toString())}
                              aria-label="Delete transaction"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                    {filteredExpenses.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={7} className="text-center py-12 text-muted-foreground">
                          {expenses.length === 0 ? (
                            <div className="max-w-md mx-auto space-y-4 py-4">
                              <div className="space-y-1">
                                <p className="text-sm font-bold uppercase font-mono text-foreground">
                                  No Transactions Recorded Yet
                                </p>
                                <p className="text-xs font-sans text-muted-foreground">
                                  Ingest your first bank extract or record a transaction to initialize your ledger archive.
                                </p>
                              </div>
                              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                                <Button
                                  type="button"
                                  onClick={() => setActiveTab("ingest")}
                                  className="h-10 rounded-[8px] bg-foreground text-background hover:bg-foreground/90 uppercase font-mono text-xs font-bold tracking-wider cursor-pointer flex items-center gap-2"
                                >
                                  <Upload className="h-3.5 w-3.5" /> Upload Statement
                                </Button>
                                <Button
                                  type="button"
                                  variant="outline"
                                  onClick={() => setIsAddOpen(true)}
                                  className="h-10 rounded-[8px] border-border bg-secondary/30 hover:bg-secondary text-foreground uppercase font-mono text-xs font-bold tracking-wider cursor-pointer flex items-center gap-2"
                                >
                                  <Plus className="h-3.5 w-3.5" /> Add Transaction
                                </Button>
                              </div>
                            </div>
                          ) : (
                            <span className="font-mono text-xs uppercase">No transactions match current filters.</span>
                          )}
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
                </div>
                )}

                {/* Mobile View: Stacked Machined Cards (mounted only on mobile viewports) */}
                {!isDesktopViewport && (
                <div className="md:hidden space-y-2.5 px-3 py-4">
                  {paginatedExpenses.map((expense) => {
                      const isIncome = parseFloat(expense.amount.toString()) > 0
                      const catObj = expense.category_id ? categoryById.get(String(expense.category_id)) : undefined
                      return (
                        <SwipeableLedgerCard
                          key={expense.id}
                          onClick={() => openAudit(expense.id)}
                          onSwipeRightToAI={() => {
                            const displayMerchant = enrichMerchant(expense.merchant).displayName
                            const amtNum = parseFloat(expense.amount.toString())
                            const formattedAmt = `${amtNum < 0 ? "-" : "+"}${currencySymbol}${Math.abs(amtNum).toFixed(2)}`
                            const dateStr = new Date(expense.date).toLocaleDateString("en-GB", {
                              day: "2-digit",
                              month: "short",
                              year: "numeric",
                            })
                            const catLabel = catObj?.name ? ` (${catObj.name})` : " (Uncategorized)"
                            window.dispatchEvent(
                              new CustomEvent("open-veril-ai", {
                                detail: {
                                  prompt: `Analyze this transaction: ${displayMerchant} for ${formattedAmt} on ${dateStr}${catLabel}. Is this recurring, anomalous, or impacting my cycle burn?`,
                                },
                              })
                            )
                          }}
                          className={cn(
                            "p-3.5 rounded-[10px] surface-instrument flex flex-col gap-3 relative glow-card cursor-pointer active:scale-[0.992]",
                            selectedIds.has(expense.id) && "bg-secondary/40 border-foreground/30"
                          )}
                        >
                          <div className="flex items-center justify-between min-w-0 gap-3 w-full">
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  handleSelectOne(expense.id)
                                }}
                                className={cn(
                                  "h-7 w-7 rounded-[6px] border flex items-center justify-center transition-all cursor-pointer shrink-0",
                                  selectedIds.has(expense.id)
                                    ? "bg-foreground border-foreground text-background shadow-sm"
                                    : "border-border/80 bg-card/40 hover:border-foreground/50 text-transparent"
                                )}
                              >
                                <Check className="h-4 w-4 stroke-[3]" />
                              </button>
                              <MerchantTile
                                merchant={expense.merchant}
                                categoryColor={catObj?.color}
                                isIncome={isIncome}
                                size="sm"
                              />
                              <div className="flex flex-col min-w-0">
                                {editingMerchantId === expense.id ? (
                                  <Input
                                    value={editingMerchantValue}
                                    onChange={(e) => setEditingMerchantValue(e.target.value)}
                                    onBlur={() => handleSaveMerchant(expense.id, editingMerchantValue)}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter") handleSaveMerchant(expense.id, editingMerchantValue)
                                      if (e.key === "Escape") setEditingMerchantId(null)
                                    }}
                                    className="h-7 text-xs font-mono bg-background border-foreground/50 px-1.5 py-0 rounded-[6px] w-full shadow-sm focus-visible:ring-1 focus-visible:ring-foreground"
                                    autoFocus
                                    onClick={(e) => e.stopPropagation()}
                                  />
                                ) : (
                                  <div 
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      setEditingMerchantId(expense.id)
                                      setEditingMerchantValue(expense.merchant || "")
                                    }}
                                    className="font-sans text-[13px] font-medium text-foreground hover:underline cursor-text flex items-center gap-1.5 min-w-0"
                                  >
                                    <span className="truncate">{enrichMerchant(expense.merchant).displayName}</span>
                                    <Edit2 className="h-3 w-3 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                                  </div>
                                )}
                                {editingDateId === expense.id ? (
                                  <Input
                                    type="date"
                                    value={editingDateValue}
                                    onChange={(e) => setEditingDateValue(e.target.value)}
                                    onBlur={() => handleSaveDate(expense.id, editingDateValue)}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter") handleSaveDate(expense.id, editingDateValue)
                                      if (e.key === "Escape") setEditingDateId(null)
                                    }}
                                    className="h-7 text-[10px] font-mono bg-background border-foreground/50 px-1.5 py-0 rounded-[6px] w-32 shadow-sm focus-visible:ring-1 focus-visible:ring-foreground mt-1"
                                    autoFocus
                                    onClick={(e) => e.stopPropagation()}
                                  />
                                ) : (
                                  <div 
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      setEditingDateId(expense.id)
                                      const d = new Date(expense.date)
                                      const yyyy = d.getFullYear()
                                      const mm = String(d.getMonth() + 1).padStart(2, '0')
                                      const dd = String(d.getDate()).padStart(2, '0')
                                      setEditingDateValue(`${yyyy}-${mm}-${dd}`)
                                    }}
                                    className="text-[10px] text-muted-foreground font-mono cursor-pointer hover:underline flex items-center gap-1.5 mt-0.5 min-w-0"
                                    title="Tap to edit date inline"
                                  >
                                    <span className="whitespace-nowrap shrink-0">
                                      {new Date(expense.date).toLocaleDateString("en-GB", {
                                        day: "2-digit",
                                        month: "short",
                                      })}
                                    </span>
                                    <span className="opacity-35 shrink-0">·</span>
                                    <span className="text-[9px] text-muted-foreground/80 truncate">
                                      {formatSourceLabel(expense.source)}
                                    </span>
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                              <div className={cn(
                                "text-xs font-mono font-bold tracking-tight mr-0.5",
                                isIncome ? "text-emerald-500" : "text-foreground"
                              )}>
                                <PrivacyValue>
                                  <CurrencyFigure
                                    amount={parseFloat(expense.amount.toString())}
                                    symbol={currencySymbol}
                                    signed={isIncome}
                                    size="sm"
                                    className={isIncome ? "text-emerald-500" : "text-foreground"}
                                  />
                                </PrivacyValue>
                              </div>
                              {!isIncome && (
                                <button
                                  type="button"
                                  onClick={() => handleToggleAnomaly(expense.id, expense.is_anomaly)}
                                  className={cn(
                                    "h-8 w-8 rounded-[7px] flex items-center justify-center transition-colors border border-transparent hover:border-amber-500/25 cursor-pointer",
                                    expense.is_anomaly 
                                      ? "text-amber-400 bg-amber-500/10 border-amber-500/25" 
                                      : "text-muted-foreground/70 hover:text-amber-400"
                                  )}
                                  title={expense.is_anomaly ? "Flagged as anomaly" : "Flag as anomaly"}
                                  aria-label="Toggle one-off anomaly"
                                >
                                  <Flame className="h-3.5 w-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleDeleteExpense(expense.id.toString())}
                                className="h-8 w-8 rounded-[7px] text-muted-foreground/70 hover:text-destructive hover:bg-destructive/10 flex items-center justify-center transition-colors cursor-pointer"
                                aria-label="Delete transaction"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2 border-t border-border/30 pt-2">
                            <div className="w-full" onClick={(e) => e.stopPropagation()}>
                              <button
                                type="button"
                                onClick={() => setCategoryPickerTarget({
                                  id: expense.id.toString(),
                                  currentCategoryId: expense.category_id ?? null,
                                  merchant: enrichMerchant(expense.merchant).displayName,
                                })}
                                className="w-full h-7 text-[10px] px-2.5 rounded-[7px] border border-border dark:border-white/[0.08] bg-foreground/[0.025] dark:bg-white/[0.025] hover:bg-foreground/[0.06] dark:hover:bg-white/[0.06] transition-colors flex items-center justify-between gap-2 cursor-pointer font-mono"
                              >
                                {catObj ? (
                                  <span className="flex items-center gap-1.5 min-w-0">
                                    <span className="h-1.5 w-1.5 rounded-full shrink-0" style={{ backgroundColor: catObj.color }} />
                                    <span className="truncate uppercase text-foreground">{catObj.name}</span>
                                  </span>
                                ) : (
                                  <span className="truncate text-muted-foreground">No category</span>
                                )}
                                <ChevronDown className="h-3 w-3 text-muted-foreground/70 shrink-0" />
                              </button>
                            </div>
                          </div>
                        </SwipeableLedgerCard>
                      )
                    })}
                  {paginatedExpenses.length === 0 && (
                    <div className="text-center py-8 px-4 text-muted-foreground">
                      {expenses.length === 0 ? (
                        <div className="space-y-4">
                          <div className="space-y-1">
                            <p className="text-xs font-bold uppercase font-mono text-foreground">
                              No Transactions Recorded Yet
                            </p>
                            <p className="text-[11px] font-sans text-muted-foreground">
                              Ingest your first statement or add a manual entry to get started.
                            </p>
                          </div>
                          <div className="flex flex-col gap-2 pt-1">
                            <Button
                              type="button"
                              onClick={() => setActiveTab("ingest")}
                              className="h-10 rounded-[8px] bg-foreground text-background hover:bg-foreground/90 uppercase font-mono text-xs font-bold tracking-wider cursor-pointer flex items-center justify-center gap-2 w-full"
                            >
                              <Upload className="h-3.5 w-3.5" /> Upload Statement
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              onClick={() => setIsAddOpen(true)}
                              className="h-10 rounded-[8px] border-border bg-secondary/30 hover:bg-secondary text-foreground uppercase font-mono text-xs font-bold tracking-wider cursor-pointer flex items-center justify-center gap-2 w-full"
                            >
                              <Plus className="h-3.5 w-3.5" /> Add Transaction
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <span className="font-mono text-xs uppercase">No transactions match current filters.</span>
                      )}
                    </div>
                  )}
                </div>
                )}
                {filteredExpenses.length > 0 && (
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-4 px-6 py-4 border-t border-border bg-card/40">
                    <div className="text-xs font-mono text-muted-foreground">
                      Showing <span className="font-bold text-foreground">{filteredExpenses.length === 0 ? 0 : (currentPage - 1) * pageSize + 1}</span> - <span className="font-bold text-foreground">{Math.min(filteredExpenses.length, currentPage * pageSize)}</span> of <span className="font-bold text-foreground">{filteredExpenses.length}</span> entries
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={currentPage === 1}
                        onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                        className="h-8 px-3 rounded-[7px] text-xs font-mono border border-border dark:border-white/[0.1] bg-foreground/[0.03] dark:bg-white/[0.03] hover:bg-foreground/[0.08] dark:hover:bg-white/[0.08] disabled:opacity-40 disabled:cursor-not-allowed transition-all font-bold uppercase cursor-pointer"
                      >
                        Previous
                      </button>
                      <div className="text-xs font-mono font-bold px-3 py-1 rounded-[7px] border border-border dark:border-white/[0.08] bg-foreground/[0.04] dark:bg-white/[0.04]">
                        Page {currentPage} / {totalPages || 1}
                      </div>
                      <button
                        type="button"
                        disabled={currentPage >= totalPages}
                        onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                        className="h-8 px-3 rounded-[7px] text-xs font-mono border border-border dark:border-white/[0.1] bg-foreground/[0.03] dark:bg-white/[0.03] hover:bg-foreground/[0.08] dark:hover:bg-white/[0.08] disabled:opacity-40 disabled:cursor-not-allowed transition-all font-bold uppercase cursor-pointer"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {(activeTab === "rules" || visitedTabs.rules) && (
          <div className={activeTab === "rules" ? "space-y-4" : "hidden"}>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-6">
              <Card className="md:col-span-1 rounded-[12px] surface-instrument border-border dark:border-white/[0.08]">
                <CardHeader>
                  <CardTitle className="text-sm font-mono uppercase tracking-wider">Add New Rule</CardTitle>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleAddRule} className="space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="keyword" className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">Merchant Keyword</Label>
                      <Input
                        id="keyword"
                        placeholder="e.g. Supermarket, Coffee..."
                        value={newRuleKeyword}
                        onChange={(e) => setNewRuleKeyword(e.target.value)}
                        required
                        className="rounded-[8px] h-10 bg-foreground/[0.03] dark:bg-white/[0.03] border-border dark:border-white/[0.1] text-base sm:text-xs"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="category" className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">Default Category</Label>
                      <Select
                        value={newRuleCategoryId}
                        onValueChange={(val: string | null) => {
                          setNewRuleCategoryId(val || "")
                        }}
                        required
                      >
                        <SelectTrigger className="w-full h-10">
                          {newRuleCategoryId ? (
                            (() => {
                              const cat = categoryById.get(String(newRuleCategoryId))
                              if (!cat) return <span className="truncate text-muted-foreground">Select category</span>
                              return (
                                <div className="flex items-center gap-1.5 overflow-hidden w-full text-xs">
                                  <div 
                                    className="h-1.5 w-1.5 rounded-full shrink-0" 
                                    style={{ backgroundColor: cat.color }} 
                                  />
                                  <span className="truncate">{cat.name}</span>
                                </div>
                              )
                            })()
                          ) : (
                            <span className="truncate text-muted-foreground">Select category</span>
                          )}
                        </SelectTrigger>
                        <SelectContent>
                          {categories.map((cat) => (
                            <SelectItem key={cat.id} value={cat.id.toString()}>
                              <div className="flex items-center gap-2">
                                <div className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: cat.color }} />
                                <span>{cat.name}</span>
                              </div>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <Button type="submit" className="w-full h-10 rounded-[8px] font-mono text-xs uppercase tracking-wider font-bold cursor-pointer">Add Rule</Button>
                  </form>
                </CardContent>
              </Card>

              <Card className="md:col-span-2 rounded-[12px] surface-instrument border-border dark:border-white/[0.08]">
                <CardHeader>
                  <CardTitle className="text-sm font-mono uppercase tracking-wider">Rules List</CardTitle>
                </CardHeader>
                <CardContent className="p-0 sm:p-6">
                  <div className="overflow-x-auto w-full">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Keyword</TableHead>
                          <TableHead>Category</TableHead>
                          <TableHead></TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {rules.map((rule) => {
                          const cat = categoryById.get(String(rule.category_id))
                          return (
                            <TableRow key={rule.id}>
                              <TableCell className="font-mono text-xs font-bold uppercase">{rule.keyword}</TableCell>
                              <TableCell>
                                {cat ? (
                                  <div className="inline-flex items-center gap-1.5 border border-border dark:border-white/[0.1] bg-foreground/[0.03] dark:bg-white/[0.03] rounded-[6px] px-2.5 py-0.5 text-[9px] font-mono font-bold uppercase tracking-tight select-none">
                                    <div className="h-1.5 w-1.5 rounded-full shrink-0" style={{ backgroundColor: cat.color }} />
                                    <span>{cat.name}</span>
                                  </div>
                                ) : (
                                  <span className="text-[9px] font-mono text-muted-foreground/60 tracking-wider">Unclassified</span>
                                )}
                              </TableCell>
                              <TableCell className="text-right">
                                <Button variant="ghost" size="icon" className="rounded-[7px] hover:bg-destructive/10 hover:text-destructive cursor-pointer" onClick={() => handleDeleteRule(rule.id.toString())} aria-label="Delete rule">
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </TableCell>
                            </TableRow>
                          )
                        })}
                      </TableBody>
                    </Table>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
          )}

          {(activeTab === "ingest" || visitedTabs.ingest) && (
          <div className={activeTab === "ingest" ? "space-y-6 pb-28 md:pb-8" : "hidden"}>
            {!parsedData ? (
              <div className="max-w-2xl mx-auto w-full">
                {/* Text / File Input Column */}
                <Card className="rounded-[12px] surface-instrument border-border dark:border-white/[0.08] overflow-hidden py-0 gap-0">
                  <CardHeader className="border-b border-border dark:border-white/[0.07] p-4 sm:p-5">
                    <div className="flex items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <CardTitle className="text-sm sm:text-base font-bold tracking-tight">
                          Import Transactions
                        </CardTitle>
                        <CardDescription className="text-xs text-muted-foreground font-sans">
                          Drop a bank statement or paste raw notes — Veril structures every entry.
                        </CardDescription>
                      </div>
                      <div className="hidden sm:flex items-center gap-1.5 shrink-0">
                        {["PDF", "CSV", "TXT"].map((fmt) => (
                          <span
                            key={fmt}
                            className="font-mono text-[9px] font-bold uppercase px-2 py-0.5 rounded-[5px] bg-foreground/[0.04] dark:bg-white/[0.04] border border-border dark:border-white/[0.08] text-muted-foreground"
                          >
                            {fmt}
                          </span>
                        ))}
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="p-4 sm:p-5 space-y-3.5 relative">
                    {isAiParsing ? (
                      /* Clean Minimalist Ingestion Processing State */
                      <div className="p-4 sm:p-5 space-y-4 rounded-[12px] bg-foreground/[0.02] dark:bg-white/[0.02] border border-border dark:border-white/[0.08]">
                        {/* Clean minimal header */}
                        <div className="flex items-center justify-between gap-4">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="relative flex h-2 w-2">
                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                              </span>
                              <span className="font-mono text-[10px] font-bold tracking-widest uppercase text-muted-foreground">
                                Processing Statement
                              </span>
                            </div>
                            <p className="text-xs text-muted-foreground font-sans">
                              Reconciling transactions, running balance deltas, and categories
                            </p>
                          </div>
                          <span className="font-mono text-xs font-bold text-foreground bg-foreground/[0.06] dark:bg-white/[0.06] border border-border dark:border-white/[0.1] px-2.5 py-1 rounded-[7px] select-none shrink-0">
                            {aiThinkingProgress}%
                          </span>
                        </div>

                        {/* Minimalist Progress Bar */}
                        <div className="w-full surface-well h-1.5 rounded-full overflow-hidden">
                          <motion.div
                            className="h-full bg-foreground rounded-full"
                            initial={{ width: "0%" }}
                            animate={{ width: `${aiThinkingProgress}%` }}
                            transition={{ duration: 0.35, ease: "easeInOut" }}
                          />
                        </div>

                        {/* Quiet 4-Stage Step List */}
                        <div className="space-y-2 pt-1">
                          {[
                            { id: 1, label: "Extract layout & column structure", detail: "Optical coordinate stream" },
                            { id: 2, label: "Reconcile balance deltas", detail: "Mathematical +/- sign verification" },
                            { id: 3, label: "Match merchant categories", detail: "Multi-lingual classification" },
                            { id: 4, label: "Verify checksum parity", detail: "Balance conservation audit" },
                          ].map((step) => {
                            const isDone = aiThinkingStage > step.id || (step.id === 4 && aiThinkingProgress === 100)
                            const isActive = aiThinkingStage === step.id && !isDone
                            
                            return (
                              <div
                                key={step.id}
                                className={cn(
                                  "flex items-center justify-between py-2.5 px-3 rounded-[8px] border transition-colors text-xs select-none",
                                  isDone
                                    ? "border-border dark:border-white/[0.08] bg-foreground/[0.03] dark:bg-white/[0.03] text-foreground"
                                    : isActive
                                    ? "border-border dark:border-white/[0.16] bg-foreground/[0.06] dark:bg-white/[0.06] text-foreground"
                                    : "border-transparent text-muted-foreground/40"
                                )}
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  {isDone ? (
                                    <Check className="h-3.5 w-3.5 text-emerald-500 shrink-0 stroke-[2.5]" />
                                  ) : isActive ? (
                                    <Loader2 className="h-3.5 w-3.5 text-foreground animate-spin shrink-0" />
                                  ) : (
                                    <div className="h-3.5 w-3.5 rounded-full border border-muted-foreground/30 shrink-0" />
                                  )}
                                  <span className={cn("font-medium", isDone && "text-foreground", isActive && "text-foreground font-semibold", !isDone && !isActive && "text-muted-foreground/50")}>
                                    {step.label}
                                  </span>
                                </div>
                                <span className="text-[10px] font-mono text-muted-foreground hidden sm:inline">
                                  {step.detail}
                                </span>
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    ) : (
                      <>
                        {/* Main File Dropzone */}
                        <div 
                          data-tour="ingest-dropzone" 
                          className="group rounded-[10px] border border-dashed border-border dark:border-white/[0.14] hover:border-foreground/50 bg-foreground/[0.02] dark:bg-white/[0.02] hover:bg-foreground/[0.04] dark:hover:bg-white/[0.04] px-4 py-5 flex flex-col items-center justify-center text-center cursor-pointer active:scale-[0.99] transition-all relative select-none"
                        >
                          <input 
                            type="file" 
                            accept=".txt,.csv,.json,.pdf" 
                            onChange={handleFileUpload} 
                            className="absolute inset-0 opacity-0 cursor-pointer z-10"
                          />
                          <div className="w-9 h-9 rounded-full bg-foreground/[0.06] dark:bg-white/[0.06] border border-border dark:border-white/[0.12] flex items-center justify-center mb-2.5 group-hover:bg-foreground group-hover:text-background group-hover:border-foreground transition-all shrink-0">
                            <Upload className="h-4 w-4 stroke-[2]" />
                          </div>
                          <p className="text-xs font-semibold tracking-tight text-foreground">
                            Drop statement file or tap to browse
                          </p>
                          <p className="text-[11px] font-sans text-muted-foreground mt-0.5">
                            PDF, CSV, TXT, or JSON extracts
                          </p>
                        </div>

                        {/* Subtle Divider */}
                        <div className="flex items-center gap-3">
                          <div className="h-px flex-1 bg-border dark:bg-white/[0.08]" />
                          <span className="font-mono text-[9px] uppercase tracking-widest text-muted-foreground/70">
                            Or paste text / quick notes
                          </span>
                          <div className="h-px flex-1 bg-border dark:bg-white/[0.08]" />
                        </div>

                        {/* Raw Text Box */}
                        <textarea
                          id="extractText"
                          rows={4}
                          aria-label="Paste statement text or quick notes"
                          className="w-full p-3 rounded-[10px] border border-border dark:border-white/[0.1] font-mono text-xs sm:text-[11px] leading-relaxed bg-foreground/[0.025] dark:bg-white/[0.025] focus:bg-white/[0.04] focus:border-foreground/40 focus:outline-none transition-all resize-none placeholder:text-muted-foreground/45 block"
                          placeholder={
                            ingestVoice.isRecording
                              ? "Listening in any language... speak your expenses naturally."
                              : ingestVoice.isTranscribing
                                ? "Transcribing voice note..."
                                : "Paste bank lines or jot quick expenses:\n02-06-2026 SALARY +2450.00\nyesterday 14.80 lidl · uber 9.50 today"
                          }
                          value={extractText}
                          onChange={(e) => setExtractText(e.target.value)}
                        />

                        {/* Inline Action Row: Standard Parse + Smart Extract + Voice Mic (trailing right per Jakob's Law) */}
                        <div className="flex items-center gap-2">
                          <Button 
                            onClick={() => handleParseExtract()} 
                            variant="outline"
                            className="flex-1 min-w-0 rounded-[9px] h-10 px-2.5 font-mono text-[10px] uppercase font-bold tracking-wider border border-border dark:border-white/[0.12] bg-foreground/[0.03] dark:bg-white/[0.03] text-muted-foreground hover:text-foreground cursor-pointer hover:bg-foreground/[0.07] dark:hover:bg-white/[0.07] flex items-center justify-center gap-1.5 whitespace-nowrap"
                          >
                            <FileText className="h-3.5 w-3.5 shrink-0" />
                            <span>Standard</span>
                          </Button>

                          <Button 
                            onClick={handleAiSmartParse} 
                            disabled={isAiParsing}
                            className="flex-[1.3] min-w-0 rounded-[9px] h-10 px-2.5 font-mono text-[10px] uppercase font-bold tracking-wider cursor-pointer flex items-center justify-center gap-1.5 transition-all leading-none bg-foreground text-background hover:bg-foreground/90 shadow-sm whitespace-nowrap"
                          >
                            <ScanText className="h-3.5 w-3.5 shrink-0" />
                            <span>{isAiParsing ? "Extracting..." : "Smart Extract"}</span>
                          </Button>

                          <button
                            type="button"
                            onClick={ingestVoice.toggleRecording}
                            disabled={ingestVoice.isTranscribing || isAiParsing}
                            title={
                              ingestVoice.isRecording
                                ? "Stop recording and transcribe"
                                : "Dictate transactions by voice (any language)"
                            }
                            aria-label={
                              ingestVoice.isRecording
                                ? "Stop voice recording"
                                : "Dictate transactions by voice"
                            }
                            className={cn(
                              "h-10 rounded-[9px] border font-mono text-[10px] font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer select-none shrink-0",
                              ingestVoice.isRecording
                                ? "px-3 bg-red-500/15 border-red-500/40 text-red-400 hover:bg-red-500/25"
                                : ingestVoice.isTranscribing
                                  ? "px-3 bg-foreground/[0.06] dark:bg-white/[0.06] border-border dark:border-white/[0.12] text-muted-foreground"
                                  : "w-10 bg-foreground/[0.03] dark:bg-white/[0.03] border-border dark:border-white/[0.12] text-muted-foreground hover:text-foreground hover:bg-foreground/[0.07] dark:hover:bg-white/[0.07]"
                            )}
                          >
                            {ingestVoice.isTranscribing ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                            ) : ingestVoice.isRecording ? (
                              <>
                                <span className="h-1.5 w-1.5 rounded-full bg-red-500 animate-pulse shrink-0" />
                                <span className="tabular-nums">{ingestVoice.formattedDuration}</span>
                                <Square className="h-2.5 w-2.5 fill-current shrink-0" />
                              </>
                            ) : (
                              <Mic className="h-4 w-4 shrink-0" />
                            )}
                          </button>
                        </div>
                      </>
                    )}
                  </CardContent>
                </Card>
              </div>
            ) : (
              <div className="w-full">
                {/* Parsed Preview Card (replaces Import card) */}
                <Card className="rounded-[12px] surface-instrument border-border dark:border-white/[0.08] py-0 gap-0">
                  <CardHeader className="border-b border-border dark:border-white/[0.08] p-4 sm:p-5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-1">
                        <CardTitle className="text-sm sm:text-base font-bold uppercase tracking-tight">
                          Statement Preview
                        </CardTitle>
                        <CardDescription className="font-mono text-[9px] uppercase text-muted-foreground">
                          Verify entries before staging to ledger archive
                        </CardDescription>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-sans font-medium h-[22px] px-2.5 rounded-[7px] border bg-foreground/[0.04] dark:bg-white/[0.04] border-border dark:border-white/[0.1] text-muted-foreground grid place-items-center leading-none select-none">
                          Period: {parsedData.month}/{parsedData.year}
                        </span>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setParsedData(null)
                            toast.info("Statement preview discarded")
                          }}
                          className="h-7 px-2.5 rounded-[7px] uppercase font-mono text-[10px] font-bold tracking-wider border-destructive/40 text-destructive hover:bg-destructive/10 cursor-pointer flex items-center gap-1"
                          title="Decline and upload different statement"
                        >
                          <X className="h-3.5 w-3.5" />
                          <span>Decline</span>
                        </Button>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="p-4 sm:p-5 space-y-5">
                    {/* Statement Summary Cards */}
                    {(() => {
                      const checkedTxs = parsedData.transactions.filter(t => t.checked)
                      const inflows = checkedTxs.filter(t => t.amount > 0)
                      const outflows = checkedTxs.filter(t => t.amount < 0)
                      const totalInflow = inflows.reduce((sum, t) => sum + t.amount, 0)
                      const totalOutflow = outflows.reduce((sum, t) => sum + Math.abs(t.amount), 0)
                      const netFlow = totalInflow - totalOutflow
                      const allChecked = parsedData.transactions.length > 0 && parsedData.transactions.every(t => t.checked)

                      return (
                        <>
                          <div className="grid grid-cols-2 sm:grid-cols-4 rounded-[10px] overflow-hidden border border-border dark:border-white/[0.08] bg-foreground/[0.02] dark:bg-white/[0.02] divide-y sm:divide-y-0 sm:divide-x divide-border dark:divide-white/[0.08]">
                            <div className="p-4 sm:p-5 space-y-1">
                              <span className="technical-label text-[9px] text-muted-foreground uppercase tracking-wider">Starting Balance</span>
                              <p className="text-xl sm:text-2xl font-mono font-bold tracking-tight text-foreground">{currencySymbol}{parsedData.startBalance.toFixed(2)}</p>
                            </div>
                            <div className="p-4 sm:p-5 space-y-1">
                              <span className="technical-label text-[9px] text-emerald-500 uppercase tracking-wider">Total Income</span>
                              <p className="text-xl sm:text-2xl font-mono font-bold tracking-tight text-emerald-500">
                                +{currencySymbol}{totalInflow.toFixed(2)}
                              </p>
                              <p className="text-[10px] font-mono text-muted-foreground">{inflows.length} items</p>
                            </div>
                            <div className="p-4 sm:p-5 space-y-1">
                              <span className="technical-label text-[9px] text-destructive uppercase tracking-wider">Total Expenses</span>
                              <p className="text-xl sm:text-2xl font-mono font-bold tracking-tight text-destructive">
                                -{currencySymbol}{totalOutflow.toFixed(2)}
                              </p>
                              <p className="text-[10px] font-mono text-muted-foreground">{outflows.length} items</p>
                            </div>
                            <div className="p-4 sm:p-5 space-y-1">
                              <span className="technical-label text-[9px] text-muted-foreground uppercase tracking-wider">Net Cash Flow</span>
                              <p className={cn("text-xl sm:text-2xl font-mono font-bold tracking-tight", netFlow >= 0 ? "text-emerald-500" : "text-destructive")}>
                                {netFlow >= 0 ? "+" : "-"}{currencySymbol}{Math.abs(netFlow).toFixed(2)}
                              </p>
                              <p className="text-[10px] font-mono text-muted-foreground">
                                {checkedTxs.length}/{parsedData.transactions.length} selected
                              </p>
                            </div>
                          </div>

                          {/* Preview Table */}
                          <div className="rounded-[10px] border border-border dark:border-white/[0.08] max-h-[360px] overflow-y-auto w-full relative p-0">
                            <table className="w-full font-mono text-[9px] table-fixed border-collapse border-spacing-0 m-0 p-0">
                              <thead className="sticky top-[-1px] z-30 bg-card shadow-sm border-b border-border m-0 p-0">
                                <tr className="bg-card m-0 p-0">
                                  <th className="w-7 p-2 text-center sticky top-[-1px] bg-card z-30 border-b border-border align-middle m-0">
                                    <div className="flex items-center justify-center">
                                      <Checkbox 
                                        checked={allChecked}
                                        onCheckedChange={(checkedVal) => {
                                          const updatedTxs = parsedData.transactions.map(t => ({ ...t, checked: checkedVal }))
                                          setParsedData({ ...parsedData, transactions: updatedTxs })
                                        }}
                                        title="Select / Deselect All"
                                      />
                                    </div>
                                  </th>
                                  <th className="w-14 sm:w-16 text-[9px] font-mono font-bold uppercase tracking-wider p-2 whitespace-nowrap sticky top-[-1px] bg-card z-30 border-b border-border text-left align-middle m-0">Date</th>
                                  <th className="text-[9px] font-mono font-bold uppercase tracking-wider p-2 sticky top-[-1px] bg-card z-30 border-b border-border text-left align-middle m-0">Merchant</th>
                                  <th className="w-24 sm:w-28 text-[9px] font-mono font-bold uppercase tracking-wider p-2 sticky top-[-1px] bg-card z-30 border-b border-border text-left align-middle m-0">Category</th>
                                  <th className="w-20 sm:w-24 text-right text-[9px] font-mono font-bold uppercase tracking-wider p-2 whitespace-nowrap sticky top-[-1px] bg-card z-30 border-b border-border align-middle m-0">Amount</th>
                                </tr>
                              </thead>
                              <tbody>
                                {parsedData.transactions.map((tx, idx) => (
                                  <tr key={tx.id} className={cn("border-b border-border/40 transition-colors hover:bg-muted/30", !tx.checked && "opacity-40 bg-muted/10")}>
                                    <td className="text-center p-1.5 w-7">
                                      <div className="flex items-center justify-center">
                                        <Checkbox 
                                          checked={tx.checked}
                                          onCheckedChange={(checkedVal) => {
                                            const updatedTxs = [...parsedData.transactions]
                                            updatedTxs[idx].checked = checkedVal
                                            setParsedData({ ...parsedData, transactions: updatedTxs })
                                          }}
                                        />
                                      </div>
                                    </td>
                                    <td className="font-mono text-[9px] p-1.5 whitespace-nowrap">
                                      {new Date(tx.date).toLocaleDateString("en-GB", { day: '2-digit', month: 'short' })}
                                    </td>
                                    <td className="font-mono text-[9px] p-1.5 uppercase truncate" title={tx.merchant}>
                                      {tx.merchant}
                                    </td>
                                    <td className="p-1.5">
                                      <Select
                                        value={tx.category_id?.toString() || "none"}
                                        onValueChange={(val: string | null) => {
                                          const catId = (!val || val === "none") ? null : parseInt(val)
                                          const updatedTxs = [...parsedData.transactions]
                                          updatedTxs[idx].category_id = catId
                                          setParsedData({ ...parsedData, transactions: updatedTxs })
                                        }}
                                      >
                                        <SelectTrigger className="h-6 text-[8px] px-1.5 py-0 w-full">
                                          {tx.category_id ? (
                                            (() => {
                                              const cat = categoryById.get(String(tx.category_id))
                                              if (!cat) return <span className="truncate text-muted-foreground">Categorize</span>
                                              return (
                                                <div className="flex items-center gap-1 overflow-hidden w-full text-[8px]">
                                                  <div 
                                                    className="h-1.5 w-1.5 rounded-full shrink-0" 
                                                    style={{ backgroundColor: cat.color }} 
                                                  />
                                                  <span className="truncate">{cat.name}</span>
                                                </div>
                                              )
                                            })()
                                          ) : (
                                            <span className="truncate text-muted-foreground">Categorize</span>
                                          )}
                                        </SelectTrigger>
                                        <SelectContent>
                                          <SelectItem value="none">Uncategorized</SelectItem>
                                          {categories.map((cat) => (
                                            <SelectItem key={cat.id} value={cat.id.toString()}>
                                              <div className="flex items-center gap-2">
                                                <div className="h-1.5 w-1.5 rounded-full shrink-0" style={{ backgroundColor: cat.color }} />
                                                <span>{cat.name}</span>
                                              </div>
                                            </SelectItem>
                                          ))}
                                        </SelectContent>
                                      </Select>
                                    </td>
                                    <td className={cn("text-right font-mono text-[9px] sm:text-[10px] font-bold p-1.5 whitespace-nowrap", tx.amount > 0 ? "text-emerald-500" : "text-foreground")}>
                                      {tx.amount > 0 ? "+" : "-"}{currencySymbol}{Math.abs(tx.amount).toFixed(2)}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </>
                      )
                    })()}

                    {/* Commit / Decline button row */}
                    <div className="flex flex-col sm:flex-row items-center gap-3">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          setParsedData(null)
                          toast.info("Statement preview discarded")
                        }}
                        className="w-full sm:w-1/3 rounded-[8px] h-11 uppercase font-mono text-[10px] font-bold tracking-widest border border-border dark:border-white/[0.12] bg-foreground/[0.03] dark:bg-white/[0.03] hover:bg-foreground/[0.08] dark:hover:bg-white/[0.08] text-muted-foreground hover:text-foreground cursor-pointer"
                      >
                        Decline & Re-upload
                      </Button>

                      <MagneticButton 
                        onClick={handleCommitIngestion} 
                        disabled={isIngesting}
                        variant="none"
                        className="w-full sm:flex-1 rounded-[8px] uppercase font-mono text-[10px] py-3.5 bg-foreground text-background font-bold tracking-widest hover:bg-foreground/90 justify-center gap-2"
                        strength={0.1}
                      >
                        {isIngesting ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" />
                            Importing Transactions...
                          </>
                        ) : (
                          <>
                            <Check className="h-4 w-4" />
                            Import {parsedData.transactions.filter(t => t.checked).length} Transactions to Ledger
                          </>
                        )}
                      </MagneticButton>
                    </div>
                  </CardContent>
                </Card>
              </div>
            )}
          </div>
          )}
        </div>
      </motion.div>
      {/* Mobile Floating Action Button (FAB) & Smooth Speed Dial Popup */}
      <MobileSpeedDialFAB
        onScanReceiptClick={handleFabScanReceiptClick}
        onIngestClick={handleFabIngestClick}
        onAddTransactionClick={handleFabAddTransactionClick}
      />

      <AuditTracePanel expenses={expenses} categories={categories} />

      {/* Floating Tactile Undo Delete Pill (Zero-Modal Non-Blocking Recovery) */}
      <AnimatePresence>
        {pendingUndoDelete && (
          <motion.div
            key={pendingUndoDelete.key}
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.96 }}
            transition={{ duration: 0.28, ease: BLENDER_EASE }}
            className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] md:bottom-6 left-1/2 -translate-x-1/2 z-[100020] w-[calc(100vw-2rem)] max-w-sm rounded-xl bg-popover/95 dark:bg-[#121218]/95 backdrop-blur-md border border-border dark:border-white/[0.14] shadow-[0_16px_48px_rgba(0,0,0,0.45)] overflow-hidden"
          >
            <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <Trash2 className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                <span className="text-[11px] font-mono text-foreground truncate">
                  Deleted{" "}
                  <span className="font-bold">
                    {enrichMerchant(pendingUndoDelete.expense.merchant).displayName}
                  </span>
                </span>
              </div>
              <button
                type="button"
                onClick={handleUndoDelete}
                className="shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[7px] bg-foreground text-background hover:bg-foreground/90 font-mono text-[10px] font-bold uppercase tracking-wider cursor-pointer active:scale-95 transition-transform"
              >
                <RotateCcw className="h-3 w-3" />
                Undo
              </button>
            </div>
            <motion.div
              initial={{ scaleX: 1 }}
              animate={{ scaleX: 0 }}
              transition={{ duration: 4.5, ease: "linear" }}
              style={{ transformOrigin: "left center" }}
              className="h-[2px] w-full bg-foreground/40"
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Shared Single-Instance Row Category Picker Drawer (replaces 100 heavy per-row Base-UI Selects) */}
      <RowCategoryPickerDrawer
        target={categoryPickerTarget}
        categories={categories}
        onClose={() => setCategoryPickerTarget(null)}
        onSelect={(txId, categoryVal) => {
          handleCategoryChange(txId, categoryVal)
          setCategoryPickerTarget(null)
        }}
      />

      {/* Custom Deletion Confirmation Dialog (NN/G Usability Guideline) */}
      <Dialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <DialogContent className="bg-popover dark:bg-[#101015] border border-border dark:border-white/[0.12] rounded-2xl p-6 font-mono text-xs w-[92vw] max-w-sm shadow-[0_24px_64px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.08)]">
          <DialogHeader className="border-b border-border dark:border-white/[0.08] pb-4 mb-4">
            <DialogTitle className="text-xs uppercase tracking-widest font-mono flex items-center gap-2 text-destructive pr-8">
              <AlertTriangle className="h-4 w-4" /> Deletion Warning
            </DialogTitle>
            <DialogDescription className="text-[10px] uppercase font-mono tracking-wider text-muted-foreground mt-1">
              Confirm permanent database removal
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <p className="text-[11px] leading-relaxed text-muted-foreground uppercase">
              Are you sure you want to permanently delete this {deleteTarget?.type}? This action is irreversible and will update all balances.
            </p>

            <div className="flex gap-2.5 pt-2">
              <Button
                variant="outline"
                onClick={() => setDeleteConfirmOpen(false)}
                className="flex-1 rounded-[8px] h-10 font-mono text-[10px] uppercase tracking-widest font-bold border border-border dark:border-white/[0.12] bg-foreground/[0.03] dark:bg-white/[0.03] hover:bg-foreground/[0.08] dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                onClick={executeDelete}
                className="flex-1 rounded-[8px] h-10 font-mono text-[10px] uppercase tracking-widest font-bold bg-destructive text-white hover:bg-destructive/85 transition-colors cursor-pointer"
              >
                Confirm Delete
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

    </>
  )
}

/**
 * Isolated Speed Dial FAB Component.
 * Encapsulating state here guarantees zero full-page re-renders of the 3000-line ExpensesView when clicked,
 * resulting in true 0ms instant click response and silky 60/120fps animations.
 */
const MobileSpeedDialFAB = memo(function MobileSpeedDialFAB({
  onIngestClick,
  onAddTransactionClick,
  onScanReceiptClick
}: {
  onIngestClick: () => void
  onAddTransactionClick: () => void
  onScanReceiptClick: () => void
}) {
  const [isOpen, setIsOpen] = useState(false)
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  useEffect(() => {
    if (!isOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsOpen(false)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [isOpen])

  if (!mounted || typeof document === "undefined") return null

  return createPortal(
    <div
      style={{ zIndex: isOpen ? 100050 : 99985 }}
      className="fixed bottom-[calc(5rem+max(0.5rem,env(safe-area-inset-bottom,0px)))] md:bottom-8 right-4 md:right-8 flex flex-col items-end pointer-events-none"
    >
      <AnimatePresence>
        {isOpen && (
          <>
            {/* Dismiss backdrop overlay */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.12 }}
              onClick={() => setIsOpen(false)}
              className="fixed inset-0 bg-background/60 backdrop-blur-xs z-40 pointer-events-auto"
            />

            {/* Speed Dial Action Cards */}
            <motion.div
              initial={{ opacity: 0, y: 12, scale: 0.92 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.94 }}
              transition={{ type: "spring", stiffness: 520, damping: 26, mass: 0.45 }}
              style={{ transformOrigin: "bottom right" }}
              className="relative z-50 mb-2.5 space-y-2 flex flex-col items-end pointer-events-auto select-none"
            >
              {/* Option 1: Scan Receipt */}
              <button
                onClick={() => {
                  setIsOpen(false)
                  onScanReceiptClick()
                }}
                className="w-48 h-12 flex items-center justify-end gap-2.5 pl-3 pr-1.5 py-1.5 bg-card/95 backdrop-blur-md border border-border text-foreground shadow-2xl hover:bg-secondary/90 transition-all cursor-pointer group active:scale-95 rounded-xl"
              >
                <div className="text-right">
                  <p className="text-[11px] font-mono font-bold uppercase tracking-wider text-foreground leading-tight whitespace-nowrap">SCAN RECEIPT</p>
                  <p className="text-[9px] font-mono text-muted-foreground uppercase leading-tight whitespace-nowrap">Camera OCR & AI Split</p>
                </div>
                <div className="w-9 h-9 rounded-lg bg-secondary border border-border flex items-center justify-center text-foreground group-hover:bg-foreground group-hover:text-background transition-colors shrink-0">
                  <Camera className="h-4 w-4 stroke-[2]" />
                </div>
              </button>

              {/* Option 2: Ingest Statement */}
              <button
                onClick={() => {
                  setIsOpen(false)
                  onIngestClick()
                }}
                className="w-48 h-12 flex items-center justify-end gap-2.5 pl-3 pr-1.5 py-1.5 bg-card/95 backdrop-blur-md border border-border text-foreground shadow-2xl hover:bg-secondary/90 transition-all cursor-pointer group active:scale-95 rounded-xl"
              >
                <div className="text-right">
                  <p className="text-[11px] font-mono font-bold uppercase tracking-wider text-foreground leading-tight whitespace-nowrap">INGEST STATEMENT</p>
                  <p className="text-[9px] font-mono text-muted-foreground uppercase leading-tight whitespace-nowrap">PDF / CSV Bank Extract</p>
                </div>
                <div className="w-9 h-9 rounded-lg bg-secondary border border-border flex items-center justify-center text-foreground group-hover:bg-foreground group-hover:text-background transition-colors shrink-0">
                  <Upload className="h-4 w-4" />
                </div>
              </button>

              {/* Option 3: Add Transaction */}
              <button
                onClick={() => {
                  setIsOpen(false)
                  onAddTransactionClick()
                }}
                className="w-48 h-12 flex items-center justify-end gap-2.5 pl-3 pr-1.5 py-1.5 bg-card/95 backdrop-blur-md border border-border text-foreground shadow-2xl hover:bg-secondary/90 transition-all cursor-pointer group active:scale-95 rounded-xl"
              >
                <div className="text-right">
                  <p className="text-[11px] font-mono font-bold uppercase tracking-wider text-foreground leading-tight whitespace-nowrap">ADD TRANSACTION</p>
                  <p className="text-[9px] font-mono text-muted-foreground uppercase leading-tight whitespace-nowrap">Manual Ledger Entry</p>
                </div>
                <div className="w-9 h-9 rounded-lg bg-secondary border border-border flex items-center justify-center text-foreground group-hover:bg-foreground group-hover:text-background transition-colors shrink-0">
                  <Plus className="h-4 w-4 stroke-[2]" />
                </div>
              </button>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Main Trigger Button */}
      <button
        onClick={() => setIsOpen(prev => !prev)}
        className={cn(
          "relative z-50 h-12 w-12 rounded-xl bg-white text-black font-extrabold shadow-2xl flex items-center justify-center hover:bg-gray-100 border border-white/20 cursor-pointer select-none transition-all active:scale-95 pointer-events-auto",
          isOpen && "bg-zinc-800 text-white border-border"
        )}
        aria-label="Ledger quick actions menu"
      >
        <motion.div
          animate={{ rotate: isOpen ? 45 : 0 }}
          transition={{ type: "spring", stiffness: 500, damping: 25 }}
        >
          <Plus className="h-6 w-6 stroke-[3]" />
        </motion.div>
      </button>
    </div>,
    document.body
  )
})

/**
 * Isolated Manual Add Transaction Drawer.
 * Encapsulating form state locally ensures 0ms keystroke input latency without
 * re-rendering the 3,000-line ExpensesView table during typing.
 */
interface AddTransactionDrawerProps {
  isOpen: boolean
  onClose: () => void
  onAddExpense: (newExpense: {
    amount: number
    merchant: string
    date: string
    category_id: number | null
    wallet_id?: string | null
    wallet_name?: string
  }) => Promise<void>
  categories: Category[]
  currencySymbol: string
}

const AddTransactionDrawer = memo(function AddTransactionDrawer({
  isOpen,
  onClose,
  onAddExpense,
  categories,
  currencySymbol,
}: AddTransactionDrawerProps) {
  const [manualAmount, setManualAmount] = useState("")
  const [manualMerchant, setManualMerchant] = useState("")
  const [manualCategoryId, setManualCategoryId] = useState("")
  const [manualDate, setManualDate] = useState(new Date().toISOString().split("T")[0])
  const [isIncome, setIsIncome] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [wallets, setWallets] = useState<{ id: string; name: string; style: string }[]>([])
  const [walletId, setWalletId] = useState("")

  useEffect(() => {
    if (!isOpen) return
    setWalletId("")
    supabase.from("wallets").select("id, name, style").order("created_at").then(({ data }) => setWallets(data || []))
  }, [isOpen])

  const sheetDragControls = useDragControls()
  const sheetDragY = useMotionValue(0)
  const sheetBackdropOpacity = useTransform(sheetDragY, [0, 320], [1, 0])

  useEffect(() => {
    if (isOpen) {
      setManualAmount("")
      setManualMerchant("")
      setManualCategoryId("")
      setManualDate(new Date().toISOString().split("T")[0])
      setIsIncome(false)
      setIsSaving(false)
      const orig = document.body.style.overflow
      document.body.style.overflow = "hidden"
      return () => {
        document.body.style.overflow = orig
      }
    }
  }, [isOpen])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!manualAmount.trim() || !manualMerchant.trim() || isSaving) {
      toast.error("Merchant and Amount are required.")
      return
    }

    const amtVal = parseFloat(manualAmount)
    if (isNaN(amtVal) || amtVal <= 0) {
      toast.error("Please enter a valid positive number for the amount.")
      return
    }
    if (amtVal > 1000000) {
      toast.error("Amount exceeds realistic limits (max €1,000,000 per transaction).")
      return
    }

    const formattedAmount = isIncome ? Math.abs(amtVal) : -Math.abs(amtVal)
    const catId = manualCategoryId && manualCategoryId !== "none" ? parseInt(manualCategoryId) : null

    setIsSaving(true)
    onClose()
    await onAddExpense({
      amount: formattedAmount,
      merchant: manualMerchant.toUpperCase().trim(),
      date: manualDate,
      category_id: catId,
      wallet_id: walletId || null,
      wallet_name: wallets.find((w) => w.id === walletId)?.name,
    })
    setIsSaving(false)
  }

  useEffect(() => {
    if (!isOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [isOpen, onClose])

  if (typeof document === "undefined") return null

  return createPortal(
    <AnimatePresence mode="wait">
      {isOpen && (
        <div className="fixed inset-0 z-[100010] flex items-end justify-center font-mono p-0 sm:p-6 select-none pointer-events-none">
          <motion.div
            key="expenses-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            style={{ opacity: sheetBackdropOpacity }}
            className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/55 to-black/25 backdrop-blur-md pointer-events-auto"
          />
          <motion.div
            key="expenses-drawer"
            style={{ y: sheetDragY }}
            onClick={(e) => e.stopPropagation()}
            initial={{ y: "100%", opacity: 0.95 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: "100%", opacity: 0 }}
            transition={{ type: "spring", damping: 30, stiffness: 450, mass: 0.6 }}
            drag="y"
            dragListener={false}
            dragControls={sheetDragControls}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={(_, info) => {
              if (info.offset.y > 80 || info.velocity.y > 250) {
                onClose()
              }
            }}
            className="relative z-10 pointer-events-auto w-full max-w-md bg-popover dark:bg-[#101015] border-t sm:border border-border dark:border-white/[0.12] text-foreground shadow-[0_-16px_48px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.08)] flex flex-col overflow-hidden max-h-[92vh] rounded-t-2xl sm:rounded-2xl pb-[env(safe-area-inset-bottom)]"
          >
            {/* Top Drag Handle Bar */}
            <div
              onPointerDown={(e) => sheetDragControls.start(e)}
              className="w-full flex justify-center pt-2.5 pb-1.5 cursor-grab active:cursor-grabbing select-none shrink-0 touch-none"
            >
              <div className="w-12 h-1 bg-foreground/20 dark:bg-white/[0.22] rounded-full" />
            </div>

            {/* Drawer Header */}
            <div
              onPointerDown={(e) => sheetDragControls.start(e)}
              className="px-5 pb-3.5 pt-1 border-b border-border dark:border-white/[0.08] flex items-center justify-between shrink-0 cursor-grab active:cursor-grabbing select-none touch-none"
            >
              <div>
                <h3 className="text-xs uppercase tracking-widest font-mono font-bold">
                  Add Entry
                </h3>
                <p className="text-[10px] text-muted-foreground font-sans mt-0.5">
                  Register transaction details manually
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="h-9 w-9 rounded-full bg-foreground/[0.05] dark:bg-white/[0.05] hover:bg-white/[0.1] border border-border dark:border-white/[0.08] flex items-center justify-center transition-all cursor-pointer"
              >
                <X className="h-4 w-4 text-muted-foreground hover:text-foreground" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-4 sm:p-5 overflow-y-auto space-y-3.5 font-mono text-xs overscroll-contain">
              {wallets.length > 0 && (
                <div role="radiogroup" aria-label="Card" className="flex gap-2 overflow-x-auto [scrollbar-width:none]">
                  {[{ id: "", name: "Main", style: "graphite" }, ...wallets].map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      role="radio"
                      aria-checked={walletId === w.id}
                      onClick={() => setWalletId(w.id)}
                      className={cn("shrink-0 flex items-center gap-2 h-9 px-3 rounded-[10px] font-sans text-xs font-semibold cursor-pointer", walletId === w.id ? "surface-elevated text-foreground ring-1 ring-foreground/50" : "surface-instrument text-muted-foreground")}
                    >
                      <span className="h-3.5 w-[22px] rounded-[4px]" style={{ background: cardStyle(w.style).face }} />
                      {w.name}
                    </button>
                  ))}
                </div>
              )}

              {/* Animated Sliding Spring Pill Transaction Type Selector */}
              <div className="relative grid grid-cols-2 gap-1 surface-well border border-border dark:border-white/[0.08] rounded-[10px] p-1 font-sans text-xs">
                {[
                  { id: false, label: "Expense" },
                  { id: true, label: "Income" },
                ].map((opt) => {
                  const active = isIncome === opt.id
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => setIsIncome(opt.id)}
                      className={cn(
                        "relative py-2 px-3 rounded-[7px] text-center cursor-pointer font-semibold select-none transition-colors duration-250 z-10",
                        active
                          ? opt.id
                            ? "text-black"
                            : "text-background"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {active && (
                        <motion.span
                          layoutId="addTxTypePill"
                          transition={{ type: "spring", stiffness: 460, damping: 32, mass: 0.65 }}
                          className={cn(
                            "absolute inset-0 rounded-[7px] -z-10 transition-colors duration-300",
                            opt.id
                              ? "bg-emerald-500 shadow-[0_0_16px_rgba(16,185,129,0.3)]"
                              : "bg-foreground shadow-sm"
                          )}
                        />
                      )}
                      {opt.label}
                    </button>
                  )
                })}
              </div>

              {/* Rolling Odometer Amount + Custom Tactile Numeric Keypad */}
              <TactileAmountKeypad
                value={manualAmount}
                onChange={setManualAmount}
                currencySymbol={currencySymbol}
                isIncome={isIncome}
              />

              {/* Merchant + Date compact row */}
              <div className="grid grid-cols-5 gap-2">
                <div className="col-span-3 space-y-1">
                  <Label htmlFor="manualMerchant" className="text-[10px] font-sans font-medium text-muted-foreground">Merchant</Label>
                  <Input
                    id="manualMerchant"
                    type="text"
                    inputMode="text"
                    required
                    placeholder="e.g. Supermarket, Coffee"
                    value={manualMerchant}
                    onChange={(e) => setManualMerchant(e.target.value)}
                    className="rounded-xl h-10 text-base sm:text-xs font-sans bg-foreground/[0.04] dark:bg-white/[0.04] border-border dark:border-white/[0.12]"
                  />
                </div>
                <div className="col-span-2 space-y-1">
                  <Label htmlFor="manualDate" className="text-[10px] font-sans font-medium text-muted-foreground">Date</Label>
                  <Input
                    id="manualDate"
                    type="date"
                    required
                    value={manualDate}
                    onChange={(e) => setManualDate(e.target.value)}
                    className="rounded-xl h-10 text-base sm:text-xs font-mono bg-foreground/[0.04] dark:bg-white/[0.04] border-border dark:border-white/[0.12]"
                  />
                </div>
              </div>

              {/* Single-row Horizontal Category Pill Bar */}
              <div className="space-y-1">
                <Label className="text-[10px] font-sans font-medium text-muted-foreground">Category</Label>
                <HorizontalPillBar className="border-b-0 pb-1">
                  <button
                    type="button"
                    onClick={() => setManualCategoryId("")}
                    className={cn(
                      "px-3 py-1.5 rounded-lg text-[10px] font-mono font-bold uppercase tracking-wider border flex items-center gap-1.5 transition-all cursor-pointer shrink-0 whitespace-nowrap",
                      !manualCategoryId || manualCategoryId === ""
                        ? "bg-foreground text-background border-foreground"
                        : "bg-foreground/[0.03] dark:bg-white/[0.03] border-border dark:border-white/[0.08] text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground shrink-0" />
                    <span>Uncategorized</span>
                  </button>
                  {categories.map((cat) => {
                    const isSelected = manualCategoryId === cat.id.toString()
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setManualCategoryId(cat.id.toString())}
                        className={cn(
                          "px-3 py-1.5 rounded-lg text-[10px] font-mono font-bold uppercase tracking-wider border flex items-center gap-1.5 transition-all cursor-pointer shrink-0 whitespace-nowrap",
                          isSelected
                            ? "bg-foreground text-background border-foreground"
                            : "bg-foreground/[0.03] dark:bg-white/[0.03] border-border dark:border-white/[0.08] text-muted-foreground hover:text-foreground"
                        )}
                      >
                        <span
                          className="h-1.5 w-1.5 rounded-full shrink-0"
                          style={{ backgroundColor: cat.color || "#10b981" }}
                        />
                        <span>{cat.name}</span>
                      </button>
                    )
                  })}
                </HorizontalPillBar>
              </div>

              <Button
                type="submit"
                disabled={isSaving || !manualAmount || !manualMerchant.trim()}
                className={cn(
                  "w-full rounded-xl h-11 font-sans text-xs font-semibold active:scale-[0.99] transition-colors duration-300 cursor-pointer overflow-hidden",
                  isIncome
                    ? "bg-emerald-500 text-black hover:bg-emerald-400"
                    : "bg-foreground text-background hover:bg-foreground/90"
                )}
              >
                <AnimatePresence mode="wait" initial={false}>
                  <motion.span
                    key={isSaving ? "saving" : isIncome ? "save-in" : "save-out"}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.16 }}
                    className="inline-block"
                  >
                    {isSaving ? "Saving..." : isIncome ? "Save Income" : "Save Expense"}
                  </motion.span>
                </AnimatePresence>
              </Button>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  )
})

/**
 * Single Shared Category Picker Drawer for Ledger History Rows.
 * Replaces 100 heavy per-row @base-ui/react/select trees with 1 portaled sheet,
 * cutting Ledger tab switching & mount times from ~480ms down to <15ms.
 */
const RowCategoryPickerDrawer = memo(function RowCategoryPickerDrawer({
  target,
  categories,
  onClose,
  onSelect,
}: {
  target: { id: string; currentCategoryId: number | null; merchant: string } | null
  categories: Category[]
  onClose: () => void
  onSelect: (txId: string, categoryVal: string) => void
}) {
  const dragControls = useDragControls()
  const dragY = useMotionValue(0)
  const backdropOpacity = useTransform(dragY, [0, 300], [1, 0])

  useEffect(() => {
    if (!target) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [target, onClose])

  if (typeof document === "undefined") return null

  return createPortal(
    <AnimatePresence>
      {target && (
        <div className="fixed inset-0 z-[100025] flex items-end sm:items-center justify-center p-0 sm:p-4 pointer-events-none">
          <motion.div
            key="row-cat-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            style={{ opacity: backdropOpacity }}
            className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/55 to-black/25 backdrop-blur-md pointer-events-auto"
          />
          <motion.div
            key="row-cat-sheet"
            style={{ y: dragY }}
            initial={{ y: "100%", opacity: 0.96 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: "100%", opacity: 0 }}
            transition={{ duration: 0.3, ease: BLENDER_EASE }}
            drag="y"
            dragListener={false}
            dragControls={dragControls}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.55 }}
            onDragEnd={(_, info) => {
              if (info.offset.y > 75 || info.velocity.y > 250) onClose()
            }}
            onClick={(e) => e.stopPropagation()}
            className="relative z-10 pointer-events-auto w-full max-w-md bg-popover dark:bg-[#101015] border-t sm:border border-border dark:border-white/[0.12] rounded-t-2xl sm:rounded-2xl shadow-[0_-16px_48px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.08)] flex flex-col overflow-hidden max-h-[80dvh]"
          >
            <div
              onPointerDown={(e) => dragControls.start(e)}
              className="w-full flex justify-center pt-2.5 pb-1.5 cursor-grab active:cursor-grabbing select-none shrink-0 touch-none"
            >
              <div className="w-12 h-1 bg-foreground/20 dark:bg-white/[0.22] rounded-full" />
            </div>

            <div className="px-5 pb-3 pt-1 border-b border-border dark:border-white/[0.08] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-xs font-mono font-bold uppercase tracking-widest text-foreground">
                  Assign Category
                </h3>
                <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                  {target.merchant}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="h-9 w-9 rounded-full bg-foreground/[0.05] dark:bg-white/[0.05] hover:bg-white/[0.1] border border-border dark:border-white/[0.08] flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="h-4 w-4 text-muted-foreground hover:text-foreground" />
              </button>
            </div>

            <div className="p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] overflow-y-auto grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onSelect(target.id, "none")}
                className={cn(
                  "p-3 rounded-[9px] border text-left text-[11px] font-mono uppercase tracking-wider flex items-center gap-2 transition-colors cursor-pointer",
                  target.currentCategoryId == null
                    ? "bg-foreground text-background border-foreground font-bold"
                    : "bg-foreground/[0.03] dark:bg-white/[0.03] hover:bg-foreground/[0.07] dark:hover:bg-white/[0.07] border-border dark:border-white/[0.08] text-muted-foreground hover:text-foreground"
                )}
              >
                <span className="h-2 w-2 rounded-full bg-muted-foreground shrink-0" />
                <span className="truncate">Uncategorized</span>
              </button>
              {categories.map((cat) => {
                const isSelected = String(target.currentCategoryId) === String(cat.id)
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => onSelect(target.id, cat.id.toString())}
                    className={cn(
                      "p-3 rounded-[9px] border text-left text-[11px] font-mono uppercase tracking-wider flex items-center gap-2 transition-colors cursor-pointer",
                      isSelected
                        ? "bg-foreground text-background border-foreground font-bold"
                        : "bg-foreground/[0.03] dark:bg-white/[0.03] hover:bg-foreground/[0.07] dark:hover:bg-white/[0.07] border-border dark:border-white/[0.08] text-foreground/90 hover:text-foreground"
                    )}
                  >
                    <span
                      className="h-2 w-2 rounded-full shrink-0"
                      style={{ backgroundColor: cat.color || "#10b981" }}
                    />
                    <span className="truncate">{cat.name}</span>
                  </button>
                )
              })}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  )
})

