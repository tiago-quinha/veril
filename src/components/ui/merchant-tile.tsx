"use client"

import React, { useState, useMemo } from "react"
import { cn } from "@/lib/utils"
import { enrichMerchant } from "@/lib/merchant-enrichment"

interface MerchantTileProps {
  merchant?: string | null
  categoryColor?: string | null
  isRecurring?: boolean
  isIncome?: boolean
  size?: "sm" | "md" | "lg"
  className?: string
}

const SIZE_MAP = {
  sm: "h-7 w-7 rounded-[7px] text-[10px]",
  md: "h-8 w-8 rounded-[8px] text-[11px]",
  lg: "h-10 w-10 rounded-[10px] text-xs",
}

/**
 * Deterministic 28-40px machined squircle merchant identity badge.
 * Displays clean brand favicon when known, gracefully falling back to
 * a crisp monogram tinted subtly by category color.
 */
export function MerchantTile({
  merchant,
  categoryColor,
  isRecurring = false,
  isIncome = false,
  size = "md",
  className,
}: MerchantTileProps) {
  const enriched = useMemo(() => enrichMerchant(merchant), [merchant])
  const [imgFailed, setImgFailed] = useState(false)

  const tintColor = isIncome ? "#10b981" : categoryColor || undefined

  return (
    <div
      className={cn(
        "relative shrink-0 inline-flex items-center justify-center font-mono font-bold tracking-tight select-none overflow-visible",
        SIZE_MAP[size],
        !tintColor && "bg-foreground/[0.05] border border-foreground/[0.09] text-foreground/75",
        className
      )}
      style={
        tintColor
          ? {
              backgroundColor: `${tintColor}18`,
              border: `1px solid ${tintColor}38`,
              color: tintColor,
            }
          : undefined
      }
    >
      {enriched.faviconUrl && !imgFailed ? (
        <img
          src={enriched.faviconUrl}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setImgFailed(true)}
          className={cn(
            "object-contain rounded-[4px]",
            size === "sm" ? "h-4 w-4" : size === "lg" ? "h-5 w-5" : "h-4 w-4"
          )}
        />
      ) : (
        <span className="leading-none">{enriched.initials}</span>
      )}

      {isRecurring && (
        <span
          title="Recurring"
          className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full bg-foreground border border-background"
        />
      )}
    </div>
  )
}
