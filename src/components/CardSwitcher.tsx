"use client"

import Link from "next/link"
import { cardStyle } from "@/components/WalletCard"
import { cn } from "@/lib/utils"

/** Picks which account the dashboard shows. Only rendered when there is more than one. */
export function CardSwitcher({ cards, activeId }: { cards: { id: string; name: string; style: string }[]; activeId: string | null }) {
  const all = [{ id: "", name: "Main", style: "graphite" }, ...cards]
  return (
    <nav aria-label="Account" className="mx-auto max-w-[1500px] w-full px-3.5 md:px-6 pt-3.5 md:pt-6 -mb-1 flex gap-2 overflow-x-auto [scrollbar-width:none]">
      {all.map((c) => {
        const active = (activeId || "") === c.id
        return (
          <Link
            key={c.id}
            href={c.id ? `/?card=${c.id}` : "/"}
            aria-current={active ? "page" : undefined}
            className={cn(
              "shrink-0 flex items-center gap-2 h-9 px-3 rounded-[10px] text-xs font-semibold transition-colors",
              active ? "surface-elevated text-foreground" : "surface-instrument text-muted-foreground hover:text-foreground",
            )}
          >
            <span className="h-3.5 w-[22px] rounded-[4px]" style={{ background: cardStyle(c.style).face }} />
            {c.name}
          </Link>
        )
      })}
    </nav>
  )
}
