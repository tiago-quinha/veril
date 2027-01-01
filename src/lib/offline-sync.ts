"use client"

import { t as tr } from "@/lib/i18n"
import { supabase } from "@/lib/supabase"
import { toast } from "sonner"
import { triggerHapticNotification } from "@/lib/haptics"
import { NotificationType } from "@capacitor/haptics"

export interface OfflineMutation {
  id: string
  type: "CREATE_TRANSACTION" | "UPDATE_TRANSACTION" | "DELETE_TRANSACTION" | "PROCESS_RECEIPT"
  payload: Record<string, unknown>
  timestamp: number
  retries: number
}

interface ParsedReceiptItem {
  name?: string
  amount: number
  suggestedCategory?: string
}

const DB_NAME = "veril_offline_vault"
const PREVIOUS_DB_NAME = "leger_offline_vault"
const STORE_MUTATIONS = "mutations"
const STORE_RECEIPTS = "offline_receipts"
const DB_VERSION = 1

let previousVaultMove: Promise<void> | null = null

/**
 * Opens or initializes the local IndexedDB offline storage
 */
async function openOfflineDB(): Promise<IDBDatabase> {
  const db = await openVault(DB_NAME)
  previousVaultMove ??= movePreviousVault(db).catch(() => {
    previousVaultMove = null
  })
  await previousVaultMove
  return db
}

/**
 * Moves changes queued offline before the rename, then deletes the previous database.
 * It is deleted only after its contents are safely stored in the current one.
 */
async function movePreviousVault(db: IDBDatabase): Promise<void> {
  const existing = await window.indexedDB.databases()
  if (!existing.some((d) => d.name === PREVIOUS_DB_NAME)) return

  const previous = await openVault(PREVIOUS_DB_NAME)
  try {
    for (const name of [STORE_MUTATIONS, STORE_RECEIPTS]) {
      const rows = await new Promise<unknown[]>((resolve, reject) => {
        const request = previous.transaction(name, "readonly").objectStore(name).getAll()
        request.onsuccess = () => resolve(request.result || [])
        request.onerror = () => reject(request.error)
      })
      const tx = db.transaction(name, "readwrite")
      rows.forEach((row) => tx.objectStore(name).put(row))
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
        tx.onabort = () => reject(tx.error)
      })
    }
  } finally {
    previous.close()
  }
  window.indexedDB.deleteDatabase(PREVIOUS_DB_NAME)
}

function openVault(name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !window.indexedDB) {
      return reject(new Error("IndexedDB not available"))
    }
    const request = window.indexedDB.open(name, DB_VERSION)

    request.onupgradeneeded = (event: IDBVersionChangeEvent) => {
      const target = event.target as IDBOpenDBRequest
      const db = target?.result as IDBDatabase
      if (db) {
        if (!db.objectStoreNames.contains(STORE_MUTATIONS)) {
          db.createObjectStore(STORE_MUTATIONS, { keyPath: "id" })
        }
        if (!db.objectStoreNames.contains(STORE_RECEIPTS)) {
          db.createObjectStore(STORE_RECEIPTS, { keyPath: "id" })
        }
      }
    }

    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

/**
 * Enqueues a mutation into the offline store
 */
export async function enqueueOfflineMutation(mutation: Omit<OfflineMutation, "id" | "timestamp" | "retries">): Promise<string> {
  const id = "mut_" + Date.now() + "_" + Math.random().toString(36).substring(2, 9)
  const fullMutation: OfflineMutation = {
    ...mutation,
    id,
    timestamp: Date.now(),
    retries: 0,
  }

  try {
    const db = await openOfflineDB()
    const tx = db.transaction(STORE_MUTATIONS, "readwrite")
    const store = tx.objectStore(STORE_MUTATIONS)
    store.put(fullMutation)
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve
      tx.onerror = reject
    })
  } catch {
    // Fallback to localStorage
    try {
      const raw = localStorage.getItem("veril_offline_mutations") || "[]"
      const list: OfflineMutation[] = JSON.parse(raw)
      list.push(fullMutation)
      localStorage.setItem("veril_offline_mutations", JSON.stringify(list))
    } catch {}
  }

  // Trigger custom event for reactive UI updates
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("veril_offline_mutation_queued", { detail: fullMutation }))
  }

  return id
}

/**
 * Retrieves all pending offline mutations
 */
export async function getPendingMutations(): Promise<OfflineMutation[]> {
  try {
    const db = await openOfflineDB()
    const tx = db.transaction(STORE_MUTATIONS, "readonly")
    const store = tx.objectStore(STORE_MUTATIONS)
    const request = store.getAll()
    const result = await new Promise<OfflineMutation[]>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result || [])
      request.onerror = () => reject(request.error)
    })
    return result
  } catch {
    try {
      const raw = localStorage.getItem("veril_offline_mutations") || "[]"
      return JSON.parse(raw)
    } catch {
      return []
    }
  }
}

/**
 * Removes a synced mutation from the store
 */
export async function removeMutation(id: string): Promise<void> {
  try {
    const db = await openOfflineDB()
    const tx = db.transaction(STORE_MUTATIONS, "readwrite")
    const store = tx.objectStore(STORE_MUTATIONS)
    store.delete(id)
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve
      tx.onerror = reject
    })
  } catch {
    try {
      const raw = localStorage.getItem("veril_offline_mutations") || "[]"
      const list: OfflineMutation[] = JSON.parse(raw)
      const filtered = list.filter(m => m.id !== id)
      localStorage.setItem("veril_offline_mutations", JSON.stringify(filtered))
    } catch {}
  }

  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("veril_offline_mutation_synced", { detail: { id } }))
  }
}

let isSyncing = false

/**
 * Flushes all pending mutations when back online
 */
export async function flushOfflineQueue(onSuccessCallback?: () => void): Promise<{ processed: number; failed: number }> {
  if (isSyncing || typeof navigator === "undefined" || !navigator.onLine) {
    return { processed: 0, failed: 0 }
  }

  const mutations = await getPendingMutations()
  if (mutations.length === 0) return { processed: 0, failed: 0 }

  isSyncing = true
  let processed = 0
  let failed = 0

  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("veril_offline_sync_started", { detail: { count: mutations.length } }))
  }

  for (const mut of mutations) {
    try {
      if (mut.type === "CREATE_TRANSACTION") {
        const { error } = await supabase.from("tracker_expense").insert(mut.payload as any)
        if (error) throw error
      } else if (mut.type === "UPDATE_TRANSACTION") {
        const { error } = await supabase.from("tracker_expense").update((mut.payload.data as any) || {}).eq("id", mut.payload.id as string)
        if (error) throw error
      } else if (mut.type === "DELETE_TRANSACTION") {
        const { error } = await supabase.from("tracker_expense").delete().eq("id", mut.payload.id as string)
        if (error) throw error
      } else if (mut.type === "PROCESS_RECEIPT") {
        const res = await fetch("/api/receipts/parse", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(mut.payload)
        })
        if (!res.ok) throw new Error("Receipt processing failed")
        const parsedData = await res.json()
        
        // Auto-insert parsed transactions
        if (parsedData?.items && Array.isArray(parsedData.items)) {
          const rows = parsedData.items.map((item: ParsedReceiptItem) => ({
            user_id: mut.payload.userId as string,
            amount: -Math.abs(item.amount),
            merchant: item.name ? `${parsedData.merchant || "Receipt"} - ${item.name}` : (parsedData.merchant || "Scanned Receipt"),
            date: parsedData.date || new Date().toISOString(),
            raw_text: `Camera Receipt OCR (${item.name || "Item"}) [ref:${mut.id}]`,
            source: "camera_receipt"
          }))
          await supabase.from("tracker_expense").insert(rows)
        }
      }

      await removeMutation(mut.id)
      processed++
    } catch (err: unknown) {
      console.warn(`[Offline Sync] Failed mutation ${mut.id}:`, err)
      failed++
    }
  }

  isSyncing = false

  if (processed > 0) {
    triggerHapticNotification(NotificationType.Success)
    toast.success(tr(processed > 1 ? "{0} changes sent" : "{0} change sent", { "0": processed }))
    if (onSuccessCallback) onSuccessCallback()
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("veril_offline_sync_completed", { detail: { processed, failed } }))
    }
  }

  return { processed, failed }
}

/**
 * Initializes automatic online/offline listeners
 */
export function initOfflineSyncListeners(onSyncSuccess?: () => void) {
  if (typeof window === "undefined") return () => {}

  const handleOnline = () => {
    flushOfflineQueue(onSyncSuccess)
  }

  window.addEventListener("online", handleOnline)
  
  // Initial check on load
  if (navigator.onLine) {
    flushOfflineQueue(onSyncSuccess)
  }

  return () => {
    window.removeEventListener("online", handleOnline)
  }
}
