"use client"

import React from "react"
import { cn } from "@/lib/utils"
import { t as tr } from "@/lib/i18n"

interface VerilAIAvatarProps {
  size?: "xs" | "sm" | "md" | "lg" | "xl"
  thinking?: boolean
  className?: string
}

const SIZE_MAP: Record<NonNullable<VerilAIAvatarProps["size"]>, string> = {
  xs: "h-4 w-4",
  sm: "h-6 w-6",
  md: "h-8 w-8",
  lg: "h-10 w-10",
  xl: "h-12 w-12",
}

/**
 * Proprietary Veril AI Icon Avatar (Liquid Obsidian Core).
 * - Crisp across 16px–48px in both Dark & Light mode.
 * - Optional GPU-only rotating emerald hairline ring when `thinking` is true.
 */
export function VerilAIAvatar({
  size = "sm",
  thinking = false,
  className,
}: VerilAIAvatarProps) {
  return (
    <span
      className={cn(
        "relative inline-flex items-center justify-center rounded-full shrink-0 select-none overflow-visible",
        SIZE_MAP[size],
        className
      )}
    >
      {thinking && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -inset-[2px] rounded-full animate-spin"
          style={{
            animationDuration: "1.6s",
            background:
              "conic-gradient(from 0deg, transparent 0deg, transparent 220deg, rgba(16,185,129,0.95) 330deg, transparent 360deg)",
            WebkitMask:
              "radial-gradient(farthest-side, transparent calc(100% - 1.5px), #000 calc(100% - 1px))",
            mask: "radial-gradient(farthest-side, transparent calc(100% - 1.5px), #000 calc(100% - 1px))",
          }}
        />
      )}
      <span
        className={cn(
          "relative block h-full w-full rounded-full overflow-hidden bg-[#09090B] ring-1 ring-black/15 dark:ring-white/15 shadow-xs",
          thinking && "ring-emerald-500/40"
        )}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/veril-ai-avatar.png"
          alt={tr("Veril AI")}
          draggable={false}
          className="h-full w-full object-cover select-none pointer-events-none"
        />
      </span>
    </span>
  )
}
