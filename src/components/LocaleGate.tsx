"use client"

import { Fragment, useEffect, useState, type ReactNode } from "react"
import { DEFAULT_LOCALE, resolveLocale, setLocale } from "@/lib/i18n"
import { useSystem } from "@/lib/SystemContext"

const STORED = "veril_lang"

/** Switches the whole tree to the language saved in the profile. The server always renders the default. */
export function LocaleGate({ children }: { children: ReactNode }) {
  const { profile } = useSystem()
  const [locale, setApplied] = useState(DEFAULT_LOCALE)

  useEffect(() => {
    if (profile?.language) localStorage.setItem(STORED, profile.language)
    const next = resolveLocale(profile?.language || localStorage.getItem(STORED))
    setLocale(next)
    setApplied(next)
    document.documentElement.lang = next
  }, [profile?.language])

  return <Fragment key={locale}>{children}</Fragment>
}
