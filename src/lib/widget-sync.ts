"use client"

import { dec } from "@/lib/i18n"
import { Capacitor, registerPlugin } from "@capacitor/core"
import { NATIVE_WIDGET } from "@/lib/native-app"

interface VerilWidgetPluginInterface {
  updateWidgetData: (options: Record<string, string>) => Promise<void>
  clear: () => Promise<void>
}

const VerilWidget = typeof window !== "undefined" && Capacitor.isNativePlatform()
  ? registerPlugin<VerilWidgetPluginInterface>(NATIVE_WIDGET)
  : null

export interface WidgetSyncData {
  currencySymbol?: string
  safeDailyBurn?: string | number
  velocity?: string
  cyclePace?: string
  surplusText?: string
  portfolioTotal?: string | number
  portfolioReturn?: string
  portfolioReturnPct?: string
  portfolioAssets?: string
  statusText?: string
  cycleBalance?: string | number
  cycleDaysInfo?: string
  mainGraphPoints?: string
  portfolioGraphPoints?: string
}

/** Empties the home screen widgets on sign-out. Older app versions do not have this and ignore it. */
export async function clearWidgets(): Promise<void> {
  try {
    await VerilWidget?.clear()
  } catch {}
}

/**
 * Pushes live financial telemetry to native Android home screen widgets
 */
export async function syncWidgetData(data: WidgetSyncData): Promise<void> {
  if (!VerilWidget) return

  try {
    const payload: Record<string, string> = {}

    if (data.currencySymbol !== undefined) payload.currencySymbol = String(data.currencySymbol)
    if (data.safeDailyBurn !== undefined) payload.safeDailyBurn = typeof data.safeDailyBurn === "number" ? data.safeDailyBurn.toFixed(2) : String(data.safeDailyBurn)
    if (data.velocity !== undefined) payload.velocity = String(data.velocity)
    if (data.cyclePace !== undefined) payload.cyclePace = String(data.cyclePace)
    if (data.surplusText !== undefined) payload.surplusText = String(data.surplusText)
    if (data.portfolioTotal !== undefined) payload.portfolioTotal = typeof data.portfolioTotal === "number" ? data.portfolioTotal.toFixed(2) : String(data.portfolioTotal)
    if (data.portfolioReturn !== undefined) payload.portfolioReturn = String(data.portfolioReturn)
    if (data.portfolioReturnPct !== undefined) payload.portfolioReturnPct = String(data.portfolioReturnPct)
    if (data.portfolioAssets !== undefined) payload.portfolioAssets = String(data.portfolioAssets)
    if (data.statusText !== undefined) payload.statusText = String(data.statusText)
    if (data.cycleBalance !== undefined) payload.cycleBalance = typeof data.cycleBalance === "number" ? data.cycleBalance.toFixed(2) : String(data.cycleBalance)
    if (data.cycleDaysInfo !== undefined) payload.cycleDaysInfo = String(data.cycleDaysInfo)
    if (data.mainGraphPoints !== undefined) payload.mainGraphPoints = String(data.mainGraphPoints)
    if (data.portfolioGraphPoints !== undefined) payload.portfolioGraphPoints = String(data.portfolioGraphPoints)

    await VerilWidget.updateWidgetData(payload)
  } catch (e) {
    console.warn("[Widget Sync Warning]:", e)
  }
}

/**
 * Global background sync for 24H portfolio intraday candles
 */
export async function syncPortfolioWidgetGlobal(currencySymbol = "€"): Promise<void> {
  if (!VerilWidget) return
  try {
    const res = await fetch("/api/portfolio/intraday")
    if (!res.ok) return
    const data = await res.json()
    if (!data.intradayTicks || data.intradayTicks.length < 2) return

    const ticks = data.intradayTicks
    const firstVal = ticks[0].valuation || 0
    const lastVal = ticks[ticks.length - 1].valuation || 0
    const diff = lastVal - firstVal
    const diffPct = firstVal > 0 ? (diff / firstVal) * 100 : 0
    const returnSign = diff >= 0 ? "+" : "-"
    const absDiff = dec(Math.abs(diff), 2)
    const absPct = dec(Math.abs(diffPct), 2)

    const graphPoints = ticks
      .map((pt: any) => pt.valuation ?? pt.closingValuation ?? 0)
      .filter((v: number) => !isNaN(v) && v > 0)

    await syncWidgetData({
      currencySymbol,
      portfolioTotal: lastVal,
      portfolioReturn: `${returnSign}${currencySymbol}${absDiff} (${returnSign}${absPct}%) 24h`,
      portfolioReturnPct: `${returnSign}${absPct}% 24h`,
      portfolioAssets: "STOCKS · ETFS · CRYPTO · CASH",
      portfolioGraphPoints: JSON.stringify(graphPoints),
    })
  } catch (e) {
    console.warn("[Global Portfolio Widget Sync Warning]:", e)
  }
}
