"use client"

import React, { useState, useRef, useEffect } from "react"
import { createPortal } from "react-dom"
import { motion, AnimatePresence } from "framer-motion"
import { Camera, Upload, X, Check, Loader2, Sparkles, AlertCircle, RefreshCw } from "lucide-react"
import { Capacitor } from "@capacitor/core"
import { Camera as CapCamera, CameraResultType, CameraSource } from "@capacitor/camera"
import { useSystem } from "@/lib/SystemContext"
import { receiptAmount, receiptGap } from "@/lib/receipt"
import { enqueueOfflineMutation } from "@/lib/offline-sync"
import { triggerHapticImpact, triggerHapticNotification } from "@/lib/haptics"
import { ImpactStyle, NotificationType } from "@capacitor/haptics"
import { toast } from "sonner"
import { cn } from "@/lib/utils"

interface ReceiptItem {
  name: string
  amount: number
  suggestedCategory: string
  selected: boolean
}

interface ParsedReceipt {
  merchant: string
  date: string
  total: number
  currency: string
  items: ReceiptItem[]
}

interface ReceiptScannerDrawerProps {
  isOpen: boolean
  onClose: () => void
  onSuccess: (newExpenses: any[]) => void
}

export function ReceiptScannerDrawer({
  isOpen,
  onClose,
  onSuccess,
}: ReceiptScannerDrawerProps) {
  const { user, currencySymbol, refreshData } = useSystem()
  const [capturedImage, setCapturedImage] = useState<string | null>(null)
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const [parsedResult, setParsedResult] = useState<ParsedReceipt | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const handleNativeCamera = async () => {
    triggerHapticImpact(ImpactStyle.Light)
    try {
      if (Capacitor.isNativePlatform()) {
        const photo = await CapCamera.getPhoto({
          resultType: CameraResultType.Base64,
          source: CameraSource.Camera,
          quality: 85,
          allowEditing: false,
        })

        if (photo.base64String) {
          const base64Data = `data:image/${photo.format || "jpeg"};base64,${photo.base64String}`
          setCapturedImage(base64Data)
          processReceipt(base64Data)
        }
      } else {
        fileInputRef.current?.click()
      }
    } catch (err: any) {
      if (!err.message?.includes("User cancelled")) {
        toast.error("Camera access error. Please grant camera permission.")
      }
    }
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    const reader = new FileReader()
    reader.onload = () => {
      const result = reader.result as string
      setCapturedImage(result)
      processReceipt(result)
    }
    reader.readAsDataURL(file)
  }

  const processReceipt = async (base64Image: string) => {
    triggerHapticImpact(ImpactStyle.Medium)

    // Check offline status
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      await enqueueOfflineMutation({
        type: "PROCESS_RECEIPT",
        payload: {
          imageBase64: base64Image,
          userId: user?.id,
          timestamp: Date.now(),
        }
      })
      triggerHapticNotification(NotificationType.Warning)
      toast.info("Offline: Receipt queued in local vault. Will decompose automatically when reconnected.")
      resetAndClose()
      return
    }

    setIsAnalyzing(true)
    setParsedResult(null)

    try {
      const res = await fetch("/api/receipts/parse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageBase64: base64Image,
          userId: user?.id,
        })
      })

      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to analyze receipt")

      const formattedItems: ReceiptItem[] = (data.items || []).map((it: any) => ({
        name: it.name || "Item",
        amount: Math.abs(Number(it.amount) || 0),
        suggestedCategory: it.suggestedCategory || "Other",
        selected: true,
      }))

      setParsedResult({
        merchant: data.merchant || "Receipt Store",
        date: data.date || new Date().toISOString().split("T")[0],
        total: Number(data.total) || 0,
        currency: data.currency || "EUR",
        items: formattedItems,
      })
      triggerHapticNotification(NotificationType.Success)
    } catch (err: any) {
      toast.error(err.message || "Failed to parse receipt with AI")
    } finally {
      setIsAnalyzing(false)
    }
  }

  const toggleItem = (index: number) => {
    triggerHapticImpact(ImpactStyle.Light)
    if (!parsedResult) return
    const updated = [...parsedResult.items]
    updated[index].selected = !updated[index].selected
    setParsedResult({ ...parsedResult, items: updated })
  }

  const handleConfirmAndLog = async (asIndividualSplits: boolean) => {
    if (!parsedResult || !user) return
    triggerHapticImpact(ImpactStyle.Heavy)
    setIsSubmitting(true)

    try {
      const selectedItems = parsedResult.items.filter(i => i.selected)
      if (selectedItems.length === 0) {
        toast.error("Please select at least one item to log.")
        setIsSubmitting(false)
        return
      }

      let entriesToInsert: any[] = []

      if (asIndividualSplits && selectedItems.length > 1) {
        entriesToInsert = selectedItems.map(item => ({
          user_id: user.id,
          amount: -Math.abs(item.amount),
          merchant: `${parsedResult.merchant} - ${item.name}`,
          date: parsedResult.date ? new Date(parsedResult.date).toISOString() : new Date().toISOString(),
          raw_text: `Camera Receipt (${parsedResult.merchant} · ${item.name})`,
          source: "camera_receipt"
        }))
      } else {
        const summaryText = selectedItems.map(i => `${i.name}: ${currencySymbol}${i.amount.toFixed(2)}`).join(", ")
        entriesToInsert = [{
          user_id: user.id,
          amount: -receiptAmount(parsedResult.total, parsedResult.items),
          merchant: parsedResult.merchant,
          date: parsedResult.date ? new Date(parsedResult.date).toISOString() : new Date().toISOString(),
          raw_text: `Camera Receipt (${parsedResult.merchant}) [${summaryText}]`,
          source: "camera_receipt"
        }]
      }

      // Check if offline
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        for (const row of entriesToInsert) {
          await enqueueOfflineMutation({
            type: "CREATE_TRANSACTION",
            payload: row
          })
        }
        toast.info("Offline: Transactions queued in local vault.")
        resetAndClose()
        return
      }

      // Online insert via Supabase
      const { data, error } = await (await import("@/lib/supabase")).supabase
        .from("tracker_expense")
        .insert(entriesToInsert)
        .select()

      if (error) throw error

      triggerHapticNotification(NotificationType.Success)
      toast.success(`✓ Logged ${entriesToInsert.length} receipt line item${entriesToInsert.length > 1 ? "s" : ""} to ledger!`)
      onSuccess(data || [])
      refreshData()
      resetAndClose()
    } catch (err: any) {
      toast.error(err.message || "Failed to persist receipt transactions")
    } finally {
      setIsSubmitting(false)
    }
  }

  const resetAndClose = () => {
    setCapturedImage(null)
    setParsedResult(null)
    setIsAnalyzing(false)
    setIsSubmitting(false)
    onClose()
  }

  if (!isOpen || typeof document === "undefined") return null

  const selectedTotal = parsedResult ? receiptAmount(parsedResult.total, parsedResult.items) : 0
  const gap = parsedResult ? receiptGap(parsedResult.total, parsedResult.items) : 0

  return createPortal(
    <AnimatePresence>
      <div className="fixed inset-0 z-[100010] flex items-end justify-center pointer-events-auto">
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={resetAndClose}
          className="fixed inset-0 bg-background/80 backdrop-blur-sm"
        />

        {/* Slide-Up Bottom Drawer */}
        <motion.div
          initial={{ y: "100%" }}
          animate={{ y: 0 }}
          exit={{ y: "100%" }}
          transition={{ type: "spring", stiffness: 380, damping: 32 }}
          drag="y"
          dragConstraints={{ top: 0, bottom: 0 }}
          dragElastic={0.2}
          onDragEnd={(_, info) => {
            if (info.offset.y > 100) resetAndClose()
          }}
          className="relative z-10 w-full max-w-xl bg-background dark:bg-[#09090b] border-t border-border dark:border-white/[0.1] rounded-t-2xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh] pb-[max(1rem,env(safe-area-inset-bottom))]"
        >
          {/* Top Drag Handle */}
          <div className="w-12 h-1 bg-muted-foreground/30 rounded-full mx-auto my-2.5 cursor-grab active:cursor-grabbing" />

          {/* Header */}
          <div className="flex items-center justify-between px-5 pb-3 border-b border-border/60">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-secondary border border-border flex items-center justify-center text-foreground">
                <Camera className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-mono font-bold uppercase tracking-wider text-foreground">
                  Receipt Deconstruction
                </h2>
                <p className="text-[10px] font-mono text-muted-foreground">
                  Camera OCR & Multiline AI Breakdown
                </p>
              </div>
            </div>
            <button
              onClick={resetAndClose}
              className="h-8 w-8 rounded-lg bg-secondary/60 hover:bg-secondary flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileChange}
            accept="image/*"
            capture="environment"
            className="hidden"
          />

          {/* Drawer Body */}
          <div className="p-5 overflow-y-auto space-y-4">
            {!capturedImage ? (
              <div className="flex flex-col items-center justify-center border-2 border-dashed border-border/80 rounded-xl p-8 text-center space-y-4 bg-secondary/10">
                <div className="w-12 h-12 rounded-xl bg-secondary border border-border flex items-center justify-center text-foreground">
                  <Camera className="h-6 w-6" />
                </div>
                <div className="space-y-1">
                  <p className="text-xs font-mono font-bold uppercase tracking-wider text-foreground">
                    Capture or Upload Receipt
                  </p>
                  <p className="text-[10px] font-mono text-muted-foreground max-w-[260px]">
                    Position supermarket or store receipt in viewfinder for instant line item decomposition.
                  </p>
                </div>
                <div className="flex gap-2 w-full max-w-xs">
                  <button
                    onClick={handleNativeCamera}
                    className="flex-1 py-2.5 bg-foreground text-background hover:bg-foreground/90 font-mono text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 rounded-lg cursor-pointer active:scale-95 transition-all"
                  >
                    <Camera className="h-4 w-4" /> Take Photo
                  </button>
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="py-2.5 px-3 bg-secondary hover:bg-secondary/80 border border-border text-foreground font-mono text-xs font-bold uppercase tracking-wider flex items-center justify-center rounded-lg cursor-pointer active:scale-95 transition-all"
                    title="Upload image file"
                  >
                    <Upload className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ) : isAnalyzing ? (
              <div className="flex flex-col items-center justify-center py-12 space-y-4 text-center">
                <Loader2 className="h-8 w-8 text-foreground animate-spin" />
                <div className="space-y-1">
                  <p className="text-xs font-mono font-bold uppercase tracking-wider text-foreground">
                    Analyzing Receipt Matrix...
                  </p>
                  <p className="text-[10px] font-mono text-muted-foreground">
                    Extracting merchant, prices, and categories via Vision AI
                  </p>
                </div>
              </div>
            ) : parsedResult ? (
              <div className="space-y-4">
                {/* Merchant & Date Summary Header */}
                <div className="flex items-center justify-between p-3.5 bg-secondary/30 border border-border/80 rounded-xl">
                  <div>
                    <span className="text-[9px] font-mono text-muted-foreground uppercase tracking-widest block">Store / Merchant</span>
                    <h3 className="text-sm font-mono font-bold uppercase text-foreground">{parsedResult.merchant}</h3>
                    <span className="text-[10px] font-mono text-muted-foreground">{parsedResult.date}</span>
                  </div>
                  <div className="text-right">
                    <span className="text-[9px] font-mono text-muted-foreground uppercase tracking-widest block">Total</span>
                    <span className="text-base font-mono font-bold text-foreground">
                      {currencySymbol}{selectedTotal.toFixed(2)}
                    </span>
                  </div>
                </div>

                {gap !== 0 && (
                  <p role="alert" className="text-[11px] text-amber-500 px-1 leading-snug">
                    The lines read add up to {currencySymbol}{(parsedResult.total - gap).toFixed(2)}, but the receipt total is {currencySymbol}{parsedResult.total.toFixed(2)}. Check them before saving. &quot;Log Single Sum&quot; uses the receipt total.
                  </p>
                )}

                {/* Line Items Checklist */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[10px] font-mono text-muted-foreground uppercase px-1">
                    <span>Item & Category</span>
                    <span>Amount</span>
                  </div>

                  <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                    {parsedResult.items.map((item, idx) => (
                      <div
                        key={idx}
                        onClick={() => toggleItem(idx)}
                        className={cn(
                          "flex items-center justify-between p-2.5 rounded-lg border text-xs font-mono transition-all cursor-pointer select-none",
                          item.selected
                            ? "bg-secondary/40 border-foreground/30 text-foreground"
                            : "bg-card/40 border-border/40 text-muted-foreground opacity-50 line-through"
                        )}
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <div
                            className={cn(
                              "h-4 w-4 rounded border flex items-center justify-center shrink-0 transition-colors",
                              item.selected ? "bg-foreground border-foreground text-background" : "border-muted-foreground"
                            )}
                          >
                            {item.selected && <Check className="h-3 w-3 stroke-[3]" />}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="font-bold truncate text-[11px] leading-tight">{item.name}</p>
                            <span className="text-[9px] text-muted-foreground block truncate">{item.suggestedCategory}</span>
                          </div>
                        </div>
                        <span className="font-bold shrink-0 ml-2">
                          {currencySymbol}{item.amount.toFixed(2)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Retake button */}
                <div className="flex justify-end">
                  <button
                    onClick={() => {
                      setCapturedImage(null)
                      setParsedResult(null)
                    }}
                    className="text-[10px] font-mono text-muted-foreground hover:text-foreground flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className="h-3 w-3" /> Retake Receipt Photo
                  </button>
                </div>
              </div>
            ) : null}
          </div>

          {/* Drawer Footer Actions */}
          {parsedResult && !isAnalyzing && (
            <div className="p-4 border-t border-border bg-card/80 backdrop-blur-md flex flex-col sm:flex-row gap-2">
              <button
                disabled={isSubmitting}
                onClick={() => handleConfirmAndLog(true)}
                className="flex-1 py-2.5 bg-foreground text-background hover:bg-foreground/90 font-mono text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 rounded-lg cursor-pointer active:scale-95 transition-all disabled:opacity-50"
              >
                {isSubmitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <>
                    <Check className="h-4 w-4" /> Log as {parsedResult.items.filter(i => i.selected).length} Itemized Splits
                  </>
                )}
              </button>
              <button
                disabled={isSubmitting}
                onClick={() => handleConfirmAndLog(false)}
                className="py-2.5 px-4 bg-secondary hover:bg-secondary/80 border border-border text-foreground font-mono text-xs font-bold uppercase tracking-wider rounded-lg cursor-pointer active:scale-95 transition-all disabled:opacity-50"
              >
                Log Single Sum
              </button>
            </div>
          )}
        </motion.div>
      </div>
    </AnimatePresence>,
    document.body
  )
}
