import React from "react"
import { cn } from "@/lib/utils"

interface LegerLogoProps {
  className?: string
  size?: number | string
  variant?: "blade" | "matrix" | "wordmark" | "full"
  showSubline?: boolean
}

/**
 * LEGER_OS // Official Brand Logo Mark (Icon 04: Refined Symmetrical 90° Blade Monolith)
 * Proportions:
 * - 240px x 240px arm span with generous 136px breathing room
 * - 84px uniform cross-section
 * - 45° precision miter and emerald leading wing
 * - Pinned optical centroid at (256, 256)
 */
export function LegerLogo({
  className,
  size = 32,
  variant = "blade",
  showSubline = true,
}: LegerLogoProps) {
  if (variant === "blade") {
    return (
      <svg
        viewBox="0 0 512 512"
        width={size}
        height={size}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={cn("shrink-0 select-none", className)}
      >
        <rect width="512" height="512" fill="#09090B" rx="100" />
        <rect x="16" y="16" width="480" height="480" fill="none" stroke="#27272A" strokeWidth="4" rx="88" />

        <g id="optically-centered-blade-refined">
          {/* Vertical Stem - Exact 90° */}
          <polygon points="154,136 238,136 238,376 154,376" fill="#F4F4F5" />
          {/* Horizontal Base */}
          <polygon points="238,292 358,292 322,376 238,376" fill="#D4D4D8" />
          {/* Emerald Leading Wing */}
          <polygon points="358,292 394,292 358,376 322,376" fill="#10B981" />
        </g>
      </svg>
    )
  }

  if (variant === "matrix") {
    return (
      <svg
        viewBox="0 0 512 512"
        width={size}
        height={size}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={cn("shrink-0 select-none", className)}
      >
        <rect width="512" height="512" fill="#09090B" rx="100" />
        <rect x="16" y="16" width="480" height="480" fill="none" stroke="#27272A" strokeWidth="4" rx="88" />

        <g font-family="-apple-system, BlinkMacSystemFont, 'Geist', 'Helvetica Neue', sans-serif" fontWeight="900">
          <text x="96" y="236" fontSize="180" fill="#F4F4F5" letterSpacing="-6">L</text>
          <rect x="290" y="196" width="126" height="38" rx="6" fill="#10B981" />
          <text x="96" y="420" fontSize="180" fill="#F4F4F5" letterSpacing="-6">O</text>
          <text x="290" y="420" fontSize="180" fill="#10B981" letterSpacing="-6">S</text>
        </g>
      </svg>
    )
  }

  if (variant === "wordmark") {
    return (
      <div className={cn("inline-flex flex-col select-none", className)}>
        <div className="flex items-baseline font-black tracking-tighter uppercase leading-none text-foreground">
          <span>LEGER</span>
          <span className="inline-block w-3.5 h-1.5 bg-emerald-500 mx-1 align-baseline self-center" />
          <span>OS</span>
        </div>
        {showSubline && (
          <span className="text-[8px] font-mono tracking-widest uppercase text-muted-foreground mt-0.5">
            Personal Finance Mainframe
          </span>
        )}
      </div>
    )
  }

  // Full lockup (Blade + Wordmark)
  return (
    <div className={cn("inline-flex items-center gap-3 select-none", className)}>
      <LegerLogo size={size} variant="blade" />
      <div className="flex flex-col">
        <div className="flex items-baseline font-black tracking-tighter uppercase leading-none text-foreground text-base">
          <span>LEGER</span>
          <span className="inline-block w-2.5 h-1 bg-emerald-500 mx-1 align-baseline self-center" />
          <span>OS</span>
        </div>
        {showSubline && (
          <span className="text-[8px] font-mono tracking-widest uppercase text-muted-foreground mt-0.5">
            Finance Mainframe
          </span>
        )}
      </div>
    </div>
  )
}
