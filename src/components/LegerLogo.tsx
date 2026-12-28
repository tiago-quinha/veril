import React from "react"
import { cn } from "@/lib/utils"

interface LegerLogoProps {
  className?: string
  size?: number | string
  variant?: "blade" | "matrix" | "wordmark" | "full"
  showSubline?: boolean
}

/**
 * VERIL // Official Brand Logo Mark (Precision Chamfered V-Prism)
 * Proportions:
 * - 284px x 244px optically balanced V-Prism inside a 512x512 machined obsidian chassis
 * - 76px uniform architectural beam cross-section
 * - Bone White (#F4F4F5) descending blade, Titanium (#D4D4D8) structural keel,
 *   and Emerald (#10B981) horizon-cut leading wing
 * - Optically centered at (256, 258)
 */
export function LegerLogo({
  className,
  size = 32,
  variant = "blade",
  showSubline = true,
}: LegerLogoProps) {
  if (variant === "blade" || variant === "matrix") {
    return (
      <svg
        viewBox="0 0 512 512"
        width={size}
        height={size}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={cn("shrink-0 select-none", className)}
        aria-label="Veril Logo"
      >
        <defs>
          <linearGradient id="veril-bezel" x1="0" y1="0" x2="512" y2="512" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#3F3F46" />
            <stop offset="50%" stopColor="#27272A" />
            <stop offset="100%" stopColor="#18181B" />
          </linearGradient>
        </defs>
        <rect width="512" height="512" fill="#09090B" rx="112" />
        <rect
          x="16"
          y="16"
          width="480"
          height="480"
          fill="none"
          stroke="url(#veril-bezel)"
          strokeWidth="4"
          rx="96"
        />

        <g id="veril-v-prism">
          {/* Right Structural Keel — Titanium (tucked 1px under top facets to eliminate subpixel anti-alias hairline) */}
          <polygon points="218,380 294,380 352.8,242 276.8,242 254,291" fill="#D4D4D8" />
          {/* Left Descending Blade — Bone White */}
          <polygon points="114,136 190,136 256,291 218,380" fill="#F4F4F5" />
          {/* Ascending Horizon Wing — Emerald */}
          <polygon points="276,244 352,244 398,136 322,136" fill="#10B981" />
        </g>
      </svg>
    )
  }

  if (variant === "wordmark") {
    return (
      <div className={cn("inline-flex flex-col select-none", className)}>
        <div className="flex items-baseline font-black tracking-[-0.04em] uppercase leading-none text-foreground">
          <span>VERIL</span>
          <span className="inline-block w-1.5 h-1.5 rounded-[2px] bg-emerald-500 ml-1 mb-[0.08em]" />
        </div>
        {showSubline && (
          <span className="text-[8px] font-mono tracking-[0.2em] uppercase text-muted-foreground mt-1">
            Payday-Cycle Finance
          </span>
        )}
      </div>
    )
  }

  // Full lockup (V-Prism + Wordmark)
  return (
    <div className={cn("inline-flex items-center gap-3 select-none", className)}>
      <LegerLogo size={size} variant="blade" />
      <div className="flex flex-col">
        <div className="flex items-baseline font-black tracking-[-0.04em] uppercase leading-none text-foreground text-base">
          <span>VERIL</span>
          <span className="inline-block w-1.5 h-1.5 rounded-[2px] bg-emerald-500 ml-1 mb-[0.06em]" />
        </div>
        {showSubline && (
          <span className="text-[8px] font-mono tracking-[0.18em] uppercase text-muted-foreground mt-0.5">
            Payday-Cycle Finance
          </span>
        )}
      </div>
    </div>
  )
}

export const VerilLogo = LegerLogo
