"use client"

import { useState } from "react"
import { createPortal } from "react-dom"
import Link from "next/link"
import { AnimatePresence, motion } from "framer-motion"
import { Check, ChevronDown } from "lucide-react"
import { cardStyle } from "@/components/WalletCard"
import { cn } from "@/lib/utils"
import { t as tr } from "@/lib/i18n"

const swatch = (style: string) => ({ background: cardStyle(style).face })

/**
 * Picks which account the dashboard shows: a small pill next to the cycle that opens a sheet.
 * Sideways swipes already change the cycle, so cards must not use them here.
 */
export function CardSwitcher({ cards, activeId }: { cards: { id: string; name: string; style: string }[]; activeId: string | null }) {
  const [open, setOpen] = useState(false)
  const all = [{ id: "", name: tr("Main"), style: "graphite" }, ...cards]
  const active = all.find((c) => c.id === (activeId || "")) || all[0]

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className="shrink-0 flex items-center gap-2 h-8 pl-1.5 pr-2 rounded-[10px] surface-instrument text-xs font-semibold cursor-pointer active:scale-[0.98]"
      >
        <span className="h-4 w-6 rounded-[4px] border border-white/20" style={swatch(active.style)} />
        <span className="max-w-[90px] truncate">{active.name}</span>
        <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
      </button>

      {typeof document !== "undefined" && createPortal(
        <AnimatePresence>
          {open && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setOpen(false)} className="fixed inset-0 z-[100030] bg-black/70 backdrop-blur-sm flex items-end justify-center">
              <motion.div
                role="dialog"
                aria-label={tr("Choose card")}
                onClick={(e) => e.stopPropagation()}
                initial={{ y: "100%" }}
                animate={{ y: 0 }}
                exit={{ y: "100%" }}
                transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
                drag="y"
                dragConstraints={{ top: 0, bottom: 0 }}
                dragElastic={{ top: 0, bottom: 0.6 }}
                onDragEnd={(_, info) => info.offset.y > 80 && setOpen(false)}
                className="w-full max-w-md bg-popover dark:bg-[#101015] border-t border-border rounded-t-2xl px-4 pt-2.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-2"
              >
                <div className="w-12 h-1 bg-foreground/20 rounded-full mx-auto mb-3" />
                {all.map((c) => (
                  <Link
                    key={c.id}
                    href={c.id ? `/?card=${c.id}` : "/"}
                    onClick={() => setOpen(false)}
                    className={cn("flex items-center gap-3 p-3 rounded-[10px]", c.id === active.id ? "surface-elevated" : "surface-instrument")}
                  >
                    <span className="h-9 w-14 rounded-[7px] border border-white/20" style={swatch(c.style)} />
                    <span className="flex-1 min-w-0 truncate text-sm font-semibold">{c.name}</span>
                    {c.id === active.id && <Check className="h-4 w-4" />}
                  </Link>
                ))}
                <Link href="/cards" className="block text-center text-[10px] font-mono font-bold uppercase tracking-wider text-muted-foreground py-2">{tr("Manage cards")}</Link>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  )
}
