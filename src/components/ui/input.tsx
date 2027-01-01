"use client"

import * as React from "react"
import { Input as InputPrimitive } from "@base-ui/react/input"

import { showDecimal, toPlainDecimal } from "@/lib/decimal-input"
import { getLocale } from "@/lib/i18n"
import { cn } from "@/lib/utils"

/**
 * A number field that takes a comma everywhere. The browser's own number field follows the browser's
 * language, so in an English one "50,5" became 505.
 */
function decimalProps({ value, onChange, min, max, step, ...rest }: React.ComponentProps<"input">): React.ComponentProps<"input"> {
  return {
    inputMode: "decimal",
    autoComplete: "off",
    ...rest,
    value: value === undefined || value === null ? value : showDecimal(value as string | number, getLocale()),
    onChange: (e) => {
      const plain = toPlainDecimal(e.target.value)
      onChange?.(Object.create(e, { target: { value: { value: plain } }, currentTarget: { value: { value: plain } } }))
    },
  }
}

/** For fields with their own look. */
function DecimalField(props: React.ComponentProps<"input">) {
  return <input {...decimalProps(props)} type="text" />
}

function Input({ className, type, ...given }: React.ComponentProps<"input">) {
  const props = type === "number" ? decimalProps(given) : given
  return (
    <InputPrimitive
      type={type === "number" ? "text" : type}
      data-slot="input"
      className={cn(
        "h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-base transition-colors outline-none file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30 dark:disabled:bg-input/80 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40",
        className
      )}
      {...props}
    />
  )
}

export { DecimalField, Input }
