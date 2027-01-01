"use client"

import React, { useState, useEffect } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { WifiOff, RefreshCw, CheckCircle2 } from "lucide-react"
import { getPendingMutations, initOfflineSyncListeners, flushOfflineQueue } from "@/lib/offline-sync"
import { useSystem } from "@/lib/SystemContext"
import { t as tr } from "@/lib/i18n"

export function OfflineSyncBanner() {
  const { refreshData } = useSystem()
  const [isOnline, setIsOnline] = useState<boolean>(true)
  const [pendingCount, setPendingCount] = useState<number>(0)
  const [isSyncing, setIsSyncing] = useState<boolean>(false)
  const [justSynced, setJustSynced] = useState<boolean>(false)

  const updatePending = async () => {
    const muts = await getPendingMutations()
    setPendingCount(muts.length)
  }

  useEffect(() => {
    if (typeof window === "undefined") return

    setIsOnline(navigator.onLine)
    updatePending()

    const handleOnline = () => {
      setIsOnline(true)
      updatePending()
    }
    const handleOffline = () => {
      setIsOnline(false)
      updatePending()
    }

    const handleQueued = () => updatePending()
    const handleSyncStart = () => setIsSyncing(true)
    const handleSyncComplete = () => {
      setIsSyncing(false)
      setJustSynced(true)
      updatePending()
      setTimeout(() => setJustSynced(false), 3000)
    }

    window.addEventListener("online", handleOnline)
    window.addEventListener("offline", handleOffline)
    window.addEventListener("veril_offline_mutation_queued", handleQueued)
    window.addEventListener("veril_offline_sync_started", handleSyncStart)
    window.addEventListener("veril_offline_sync_completed", handleSyncComplete)

    const cleanup = initOfflineSyncListeners(() => {
      refreshData()
    })

    return () => {
      window.removeEventListener("online", handleOnline)
      window.removeEventListener("offline", handleOffline)
      window.removeEventListener("veril_offline_mutation_queued", handleQueued)
      window.removeEventListener("veril_offline_sync_started", handleSyncStart)
      window.removeEventListener("veril_offline_sync_completed", handleSyncComplete)
      cleanup()
    }
  }, [refreshData])

  if (isOnline && pendingCount === 0 && !isSyncing && !justSynced) {
    return null
  }

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -8 }}
        className="w-full bg-zinc-950 border-b border-border/80 px-4 py-2 flex items-center justify-between text-xs font-mono select-none"
      >
        <div className="flex items-center gap-2">
          {!isOnline ? (
            <>
              <WifiOff className="h-3.5 w-3.5 text-amber-500 animate-pulse" />
              <span className="text-amber-400 font-bold uppercase tracking-wider text-[10px]">{tr("Offline Vault Mode")}</span>
              {pendingCount > 0 && (
                <span className="text-muted-foreground text-[10px]">
                  · {tr(pendingCount > 1 ? "{0} changes will be sent when you are back online" : "{0} change will be sent when you are back online", { "0": pendingCount })}</span>
              )}
            </>
          ) : isSyncing ? (
            <>
              <RefreshCw className="h-3.5 w-3.5 text-blue-400 animate-spin" />
              <span className="text-blue-400 font-bold uppercase tracking-wider text-[10px]">{tr("Syncing ")}{pendingCount}{tr(" queued change")}{pendingCount > 1 ? "s" : ""}...
              </span>
            </>
          ) : justSynced ? (
            <>
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
              <span className="text-emerald-400 font-bold uppercase tracking-wider text-[10px]">{tr("All offline changes synchronized")}</span>
            </>
          ) : (
            <>
              <span className="text-muted-foreground text-[10px]">
                {tr(pendingCount > 1 ? "{0} changes waiting for a connection" : "{0} change waiting for a connection", { "0": pendingCount })}</span>
            </>
          )}
        </div>

        {isOnline && pendingCount > 0 && !isSyncing && (
          <button
            onClick={() => flushOfflineQueue(() => refreshData())}
            className="px-2 py-0.5 bg-secondary hover:bg-foreground hover:text-background text-[9px] uppercase font-bold tracking-wider transition-colors cursor-pointer border border-border"
          >{tr("Sync Now")}</button>
        )}
      </motion.div>
    </AnimatePresence>
  )
}
