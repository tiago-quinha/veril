"use client"

import React, { useEffect, useState } from "react"
import Link from "next/link"
import { toast } from "sonner"
import { supabase } from "@/lib/supabase"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import type { RecoveryLink } from "@/lib/recovery"
import { t as tr } from "@/lib/i18n"

const MIN_LENGTH = 8

export function NewPasswordForm({ link }: { link: Extract<RecoveryLink, { kind: "reset" }> }) {
  const [error, setError] = useState(link.error || "")
  const [ready, setReady] = useState(false)
  const [password, setPassword] = useState("")
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!link.tokens) return
    supabase.auth.setSession(link.tokens).then(({ error }) => {
      if (error) setError("This reset link is no longer valid. Ask for a new one.")
      else setReady(true)
      // Keep the tokens out of the address bar and the history
      window.history.replaceState(null, "", "/auth/confirm?type=recovery")
    })
  }, [link.tokens])

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    const { error } = await supabase.auth.updateUser({ password })
    if (error) {
      toast.error(tr(error.message))
      setSaving(false)
      return
    }
    // Whoever had the old password may also have the link that sends purchases to this account
    await fetch("/api/user/sync-token", { method: "POST" }).catch(() => {})
    toast.success(tr("Password changed."))
    window.location.href = "/"
  }

  return (
    <main className="min-h-[100dvh] flex items-center justify-center p-6 bg-background">
      <div className="w-full max-w-sm surface-instrument rounded-[10px] border border-border p-6 space-y-4">
        <h1 className="text-2xl font-bold tracking-tight">{tr("Choose a new password")}</h1>

        {error ? (
          <>
            <p role="alert" className="text-sm text-muted-foreground">{tr(error)}</p>
            <Link href="/login" className="block text-center rounded-[7px] bg-foreground text-background text-sm font-bold py-3">{tr("Back to sign in")}</Link>
          </>
        ) : (
          <form onSubmit={save} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="new-password">{tr("New password")}</Label>
              <Input
                id="new-password"
                type="password"
                autoComplete="new-password"
                minLength={MIN_LENGTH}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">{tr("At least {0} characters.", { "0": MIN_LENGTH })}</p>
            </div>
            <button
              type="submit"
              disabled={!ready || saving}
              className="w-full rounded-[7px] bg-foreground text-background text-sm font-bold py-3 disabled:opacity-50 cursor-pointer"
            >
              {saving ? tr("Saving...") : ready ? tr("Save password") : tr("Checking the link...")}
            </button>
          </form>
        )}
      </div>
    </main>
  )
}
