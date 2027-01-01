"use client"

import React, { useState, useMemo } from "react"
import { cn } from "@/lib/utils"
import { enrichMerchant } from "@/lib/merchant-enrichment"
import { t as tr } from "@/lib/i18n"

interface MerchantTileProps {
  merchant?: string | null
  categoryColor?: string | null
  isRecurring?: boolean
  isIncome?: boolean
  size?: "sm" | "md" | "lg"
  className?: string
}

const SIZE_MAP = {
  sm: "h-8 w-8 rounded-[8px] text-[10px]",
  md: "h-9 w-9 rounded-[9px] text-[11px]",
  lg: "h-10 w-10 rounded-[10px] text-xs",
}

/**
 * Deterministic 32-40px machined monochrome squircle merchant identity badge.
 * Displays full-bleed brand logos filling the entire squircle when known,
 * gracefully falling back to a neutral monochrome monogram.
 */
export function MerchantTile({
  merchant,
  isRecurring = false,
  size = "md",
  className,
}: MerchantTileProps) {
  const enriched = useMemo(() => enrichMerchant(merchant), [merchant])
  const [imgFailed, setImgFailed] = useState(false)

  const hasBrandLogo = Boolean(enriched.faviconUrl && !imgFailed)

  return (
    <div
      className={cn(
        "relative shrink-0 inline-flex items-center justify-center font-mono font-semibold tracking-tight select-none overflow-visible",
        "bg-foreground/[0.045] dark:bg-white/[0.045] border border-border/80 dark:border-white/[0.09] text-foreground/75",
        SIZE_MAP[size],
        className
      )}
    >
      {hasBrandLogo ? (
        <span className="h-full w-full rounded-[inherit] overflow-hidden block">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={enriched.faviconUrl!}
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover block"
          />
        </span>
      ) : (
        <span className="leading-none">{enriched.initials}</span>
      )}

      {isRecurring && (
        <span
          title={tr("Recurring")}
          className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full bg-foreground border border-background z-10"
        />
      )}
    </div>
  )
}
