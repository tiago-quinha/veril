"use client"

import { useEffect, useState } from "react"
import { Capacitor, registerPlugin } from "@capacitor/core"
import { RotateCcw } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { NATIVE_BANK_SYNC } from "@/lib/native-app"
import { useSystem } from "@/lib/SystemContext"
import { t as tr } from "@/lib/i18n"
import { cn } from "@/lib/utils"

/** Reads the bank alerts still in the notification shade. Only shows in the Android app with access granted. */
export function ScanAlertsButton() {
  const { isPro, refreshData } = useSystem()
  const [canScan, setCanScan] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    registerPlugin<any>(NATIVE_BANK_SYNC)
      .isNotificationAccessGranted()
      .then((res: any) => setCanScan(!!res.granted))
      .catch(() => {})
  }, [])

  if (!isPro || !canScan) return null

  const scan = async () => {
    setBusy(true)
    try {
      const res = await registerPlugin<any>(NATIVE_BANK_SYNC).syncActiveNotifications()
      if (res?.processedCount > 0) {
        toast.success(tr("Captured {processedCount} missed bank alert(s)!", { processedCount: res.processedCount }))
        refreshData()
      } else {
        toast.success(tr("Active bank alerts up to date."))
      }
    } catch {
      toast.error(tr("Could not scan active notifications."))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Button
      variant="ghost"
      onClick={scan}
      disabled={busy}
      aria-label={tr("Check Now")}
      className="h-9 text-[9px] uppercase font-mono tracking-wider border border-border hover:bg-secondary/30 text-foreground rounded-[8px] px-2.5 cursor-pointer flex items-center gap-1.5 select-none shrink-0"
    >
      <RotateCcw className={cn("h-3.5 w-3.5 shrink-0", busy && "animate-spin")} />
      <span>{tr("Scan")}</span>
    </Button>
  )
}
