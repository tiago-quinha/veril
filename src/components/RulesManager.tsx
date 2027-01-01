"use client"

import React, { useEffect, useState } from "react"
import { createPortal } from "react-dom"
import { motion, AnimatePresence, useDragControls } from "framer-motion"
import { ArrowRight, Pencil, Plus, Search, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select"
import { t as tr } from "@/lib/i18n"

type Id = number | string

export interface MerchantRule {
  id: Id
  keyword: string
  category_id: Id
}

interface RuleCategory {
  id: Id
  name: string
  color?: string
}

interface RulesManagerProps {
  rules: MerchantRule[]
  categories: RuleCategory[]
  onAdd: (keyword: string, categoryId: string) => void
  onUpdate: (id: Id, keyword: string, categoryId: string) => void
  onDelete: (id: Id) => void
}

/** Merchant rules as "description contains X -> category Y" rows, with add and edit in a bottom drawer. */
export function RulesManager({ rules, categories, onAdd, onUpdate, onDelete }: RulesManagerProps) {
  const [query, setQuery] = useState("")
  // null = drawer closed, "new" = adding, otherwise the rule being edited
  const [editing, setEditing] = useState<MerchantRule | "new" | null>(null)

  const categoryOf = (rule: MerchantRule) => categories.find((c) => String(c.id) === String(rule.category_id))

  const q = query.trim().toLowerCase()
  const shown = q
    ? rules.filter((r) => r.keyword.toLowerCase().includes(q) || categoryOf(r)?.name.toLowerCase().includes(q))
    : rules

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[11px] font-sans text-muted-foreground leading-snug">
          {tr("When a description contains the word, the transaction goes to that category.")}
        </p>
        <Button
          type="button"
          onClick={() => setEditing("new")}
          className="h-9 px-3 shrink-0 rounded-[8px] bg-foreground text-background hover:bg-foreground/90 uppercase font-mono text-[9px] font-bold tracking-wider cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5 mr-1" />
          {tr("New rule")}
        </Button>
      </div>

      {rules.length > 5 && (
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground/60" />
          <Input
            aria-label={tr("Search rules")}
            placeholder={tr("Search rules")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="h-8 pl-9 pr-3 text-xs bg-card border border-border/60 rounded-none font-sans text-foreground placeholder:text-muted-foreground/40"
          />
        </div>
      )}

      {rules.length > 0 && (
        <span className="block text-[9px] font-mono font-bold uppercase tracking-wider text-muted-foreground">
          {q
            ? tr("{shown} of {total} rules", { shown: shown.length, total: rules.length })
            : rules.length === 1
              ? tr("1 rule")
              : tr("{total} rules", { total: rules.length })}
        </span>
      )}

      {shown.length === 0 ? (
        <div className="p-6 text-center text-[11px] text-muted-foreground border border-dashed border-border dark:border-white/[0.1] rounded-[10px]">
          {rules.length === 0 ? tr("No rules yet") : tr("No matching rules found")}
        </div>
      ) : (
        <ul className="border border-border dark:border-white/[0.08] rounded-[10px] divide-y divide-border dark:divide-white/[0.06] bg-foreground/[0.015] dark:bg-white/[0.015] overflow-hidden">
          {shown.map((rule) => {
            const cat = categoryOf(rule)
            return (
              <li key={rule.id} className="flex items-stretch">
                <button
                  type="button"
                  onClick={() => setEditing(rule)}
                  className="flex-1 min-w-0 flex items-center gap-3 pl-3 pr-2 py-2.5 text-left hover:bg-foreground/[0.04] dark:hover:bg-white/[0.04] transition-colors cursor-pointer"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <span className="block truncate text-[13px] font-mono font-bold uppercase text-foreground">{rule.keyword}</span>
                    <span className="flex items-center gap-1.5 min-w-0 text-[11px] font-sans text-muted-foreground">
                      <ArrowRight className="h-3 w-3 shrink-0" aria-hidden />
                      <span className="h-2 w-2 rounded-full shrink-0 bg-muted-foreground/40" style={{ backgroundColor: cat?.color }} />
                      <span className="truncate">{cat?.name || tr("Unclassified")}</span>
                    </span>
                  </div>
                  <Pencil className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60" aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(rule.id)}
                  aria-label={tr("Delete rule")}
                  className="w-11 shrink-0 flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {editing !== null && (
              <RuleDrawer
                rule={editing === "new" ? null : editing}
                categories={categories}
                onClose={() => setEditing(null)}
                onSave={(keyword, categoryId) => {
                  if (editing === "new") onAdd(keyword, categoryId)
                  else onUpdate(editing.id, keyword, categoryId)
                  setEditing(null)
                }}
              />
            )}
          </AnimatePresence>,
          document.body
        )}
    </div>
  )
}

function RuleDrawer({
  rule,
  categories,
  onClose,
  onSave,
}: {
  rule: MerchantRule | null
  categories: RuleCategory[]
  onClose: () => void
  onSave: (keyword: string, categoryId: string) => void
}) {
  const dragControls = useDragControls()
  const [keyword, setKeyword] = useState(rule?.keyword ?? "")
  const [categoryId, setCategoryId] = useState(rule ? String(rule.category_id) : "")
  const selected = categories.find((c) => String(c.id) === categoryId)

  // Capture phase, so Escape closes this drawer and not the sheet underneath.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      e.stopImmediatePropagation()
      onClose()
    }
    window.addEventListener("keydown", onKey, true)
    return () => window.removeEventListener("keydown", onKey, true)
  }, [onClose])

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!keyword.trim() || !categoryId) return
    onSave(keyword.trim(), categoryId)
  }

  return (
    <div className="fixed inset-0 z-[100050] overflow-hidden pointer-events-none">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.15 }}
        onClick={onClose}
        className="absolute inset-0 bg-black/70 backdrop-blur-sm pointer-events-auto"
      />
      <motion.div
        role="dialog"
        aria-modal="true"
        drag="y"
        dragListener={false}
        dragControls={dragControls}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 0.6 }}
        onDragEnd={(_, info) => {
          if (info.offset.y > 80 || info.velocity.y > 250) onClose()
        }}
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ type: "spring", damping: 28, stiffness: 320 }}
        className="absolute pointer-events-auto bottom-0 left-0 right-0 mx-auto w-full sm:max-w-md max-h-[92vh] overflow-y-auto rounded-t-2xl border-t border-x border-border dark:border-white/[0.12] bg-popover dark:bg-[#09090b] shadow-[0_-16px_48px_rgba(0,0,0,0.75)] pb-[env(safe-area-inset-bottom)]"
      >
        <div
          className="w-full flex justify-center pt-2.5 pb-2 cursor-grab active:cursor-grabbing select-none touch-none"
          onPointerDown={(e) => dragControls.start(e)}
        >
          <div className="w-12 h-1 rounded-full bg-muted-foreground/30" />
        </div>

        <form onSubmit={submit} className="px-4 pt-1 pb-5 space-y-4">
          <h3 className="text-base font-bold tracking-tight text-foreground">{rule ? tr("Edit rule") : tr("New rule")}</h3>

          <div className="space-y-1.5">
            <Label htmlFor="rule-keyword" className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
              {tr("When the description contains")}
            </Label>
            <Input
              id="rule-keyword"
              placeholder={tr("Merchant Keyword (e.g. UBER, APPLE)")}
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              autoComplete="off"
              className="h-11 rounded-[8px] text-base sm:text-xs font-mono uppercase bg-background/80 border-border dark:border-white/[0.1]"
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">{tr("Category")}</Label>
            <Select value={categoryId} onValueChange={(val: string | null) => setCategoryId(val || "")}>
              <SelectTrigger className="px-3 h-11 w-full">
                {selected ? (
                  <div className="flex items-center gap-2 overflow-hidden">
                    <div className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: selected.color }} />
                    <span className="truncate">{selected.name}</span>
                  </div>
                ) : (
                  <span className="text-muted-foreground">{tr("Select category")}</span>
                )}
              </SelectTrigger>
              <SelectContent>
                {categories.map((c) => (
                  <SelectItem key={c.id} value={String(c.id)}>
                    <div className="flex items-center gap-2">
                      <div className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: c.color }} />
                      <span>{c.name}</span>
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              className="h-11 px-4 rounded-[8px] font-mono text-[10px] uppercase tracking-wider font-bold cursor-pointer"
            >
              {tr("Cancel")}
            </Button>
            <Button
              type="submit"
              disabled={!keyword.trim() || !categoryId}
              className="h-11 flex-1 rounded-[8px] bg-foreground text-background hover:bg-foreground/90 font-mono text-[10px] uppercase tracking-wider font-bold cursor-pointer"
            >
              {rule ? tr("Save") : tr("Add Rule")}
            </Button>
          </div>
        </form>
      </motion.div>
    </div>
  )
}
