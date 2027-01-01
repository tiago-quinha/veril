"use client"

import { motion } from "framer-motion"
import { PrivacyValue } from "@/components/ui/privacy-value"
import { cn } from "@/lib/utils"
import { t as tr, dec } from "@/lib/i18n"

// Card finishes. Deliberately generic: no bank or network branding.
export const CARD_STYLES: Record<string, { face: string; ink: "light" | "dark" }> = {
  graphite: { face: "linear-gradient(140deg,#4a4a52 0%,#1c1c21 48%,#0a0a0c 100%)", ink: "light" },
  ember: { face: "linear-gradient(140deg,#ffb37a 0%,#e4570f 46%,#5c1d06 100%)", ink: "light" },
  iris: { face: "linear-gradient(140deg,#b9a7ff 0%,#6431d9 48%,#1c0b45 100%)", ink: "light" },
  ocean: { face: "linear-gradient(140deg,#8fd3f4 0%,#1e5bd6 48%,#0a1440 100%)", ink: "light" },
  rose: { face: "linear-gradient(140deg,#ffc2cc 0%,#d11a4a 48%,#420414 100%)", ink: "light" },
  forest: { face: "linear-gradient(140deg,#a7e8bd 0%,#1f7a4d 48%,#062416 100%)", ink: "light" },
  pearl: { face: "linear-gradient(140deg,#ffffff 0%,#d9d9de 48%,#8e8e99 100%)", ink: "dark" },
}

export const cardStyle = (key: string) => CARD_STYLES[key] || CARD_STYLES.graphite

// Fine engraved rings, like the security print on a banknote
const ENGRAVING = "repeating-radial-gradient(circle at 115% -20%, transparent 0 9px, currentColor 9px 10px)"
const FLIP = { duration: 0.9, ease: [0.22, 1, 0.36, 1] as const }

function Chip() {
  return (
    <svg viewBox="0 0 44 32" className="h-8 w-11" aria-hidden>
      <rect width="44" height="32" rx="6" fill="#d8b56a" />
      <rect x="1" y="1" width="42" height="30" rx="5" fill="none" stroke="#fff3cf" strokeOpacity=".7" />
      <path d="M0 11h13a4 4 0 0 1 4 4v2a4 4 0 0 1-4 4H0M44 11H31a4 4 0 0 0-4 4v2a4 4 0 0 0 4 4h13M17 16h10M22 0v9M22 23v9" fill="none" stroke="#7a5c1e" strokeWidth="1.2" />
    </svg>
  )
}

function Contactless() {
  return (
    <svg viewBox="0 0 20 24" className="h-5 w-4 opacity-80" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M3 8c2 2.5 2 5.500 0 8M8 5c3.500 4 3.500 10 0 14M13 2c5 6 5 14 0 20" />
    </svg>
  )
}

export interface WalletCardProps {
  name: string
  last4?: string | null
  styleKey: string
  balance: number
  symbol: string
  since?: string
  flipped?: boolean
}

export function WalletCard({ name, last4, styleKey, balance, symbol, since, flipped = false }: WalletCardProps) {
  const style = cardStyle(styleKey)
  const ink = style.ink === "dark" ? "text-zinc-900" : "text-white"
  const face = "absolute inset-0 rounded-[18px] overflow-hidden border border-white/20 [backface-visibility:hidden]"
  const money = <PrivacyValue>{balance < 0 ? "-" : ""}{symbol}{dec(Math.abs(balance), 2)}</PrivacyValue>

  return (
    <div className="w-full aspect-[1.586] [perspective:1200px]">
      <motion.div
        className="relative h-full w-full [transform-style:preserve-3d]"
        initial={false}
        animate={{ rotateY: flipped ? 180 : 0 }}
        transition={FLIP}
      >
        {/* Front */}
        <div className={cn(face, ink, "shadow-[0_26px_50px_-18px_rgba(0,0,0,0.8)]")} style={{ background: style.face }}>
          <div aria-hidden className="absolute inset-0 opacity-[0.09]" style={{ backgroundImage: ENGRAVING }} />
          <div aria-hidden className="absolute inset-0 bg-gradient-to-br from-white/20 via-transparent to-transparent" />
          <div className="relative h-full p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-3">
              <span className="text-[13px] font-semibold tracking-tight truncate">{name || tr("New card")}</span>
              <Contactless />
            </div>
            <Chip />
            <div className="flex items-end justify-between gap-3">
              <span className="text-[26px] leading-none font-mono font-bold tracking-tighter">{money}</span>
              <span className="text-[12px] font-mono tracking-[0.18em] opacity-75">•••• {last4}</span>
            </div>
          </div>
        </div>

        {/* Back */}
        <div className={cn(face, ink, "[transform:rotateY(180deg)]")} style={{ background: style.face }}>
          <div aria-hidden className="absolute inset-0 opacity-[0.07]" style={{ backgroundImage: ENGRAVING }} />
          <div className="relative h-full flex flex-col justify-between">
            <div className="mt-5 h-11 bg-black/85" />
            <div className="mx-5 h-9 rounded-md bg-white/85 text-zinc-800 px-3 flex items-center justify-end">
              <span className="text-sm italic font-serif truncate">{name || tr("New card")}</span>
            </div>
            <div className="p-5 pt-0 flex items-end justify-between gap-3 text-[11px] font-mono">
              <span className="opacity-75">{since ? tr("Added {since}", { since: since }) : tr("Your main account")}</span>
              <span className="font-bold tracking-tight text-sm">veril</span>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  )
}
