import { afterEach, describe, expect, it } from "vitest"
import { cycleText, dec, DEFAULT_LOCALE, resolveLocale, setLocale, t, translate } from "./i18n"

const pt = { "Save": "Guardar", "{count} days left": "Faltam {count} dias" }

afterEach(() => setLocale(DEFAULT_LOCALE))

describe("translate", () => {
  it("looks the English sentence up for Portuguese", () => {
    expect(translate("pt-PT", "Save", undefined, pt)).toBe("Guardar")
    expect(translate("pt-BR", "Save", undefined, pt)).toBe("Guardar")
  })

  it("keeps English for other languages and for anything not translated yet", () => {
    expect(translate("en-US", "Save", undefined, pt)).toBe("Save")
    expect(translate("pt-PT", "Delete everything", undefined, pt)).toBe("Delete everything")
  })

  it("fills in the values after translating", () => {
    expect(translate("pt-PT", "{count} days left", { count: 3 }, pt)).toBe("Faltam 3 dias")
    expect(translate("en-GB", "{count} days left", { count: 3 }, pt)).toBe("3 days left")
  })

  it("keeps the spaces around a fragment", () => {
    expect(translate("pt-PT", " Save ", undefined, pt)).toBe(" Guardar ")
  })
})

describe("resolveLocale", () => {
  it("treats the untouched account default as Portuguese", () => {
    expect(resolveLocale("en-US")).toBe("pt-PT")
    expect(resolveLocale(null)).toBe("pt-PT")
    expect(resolveLocale("en")).toBe("pt-PT")
    expect(resolveLocale("en-GB")).toBe("en-GB")
  })
})

describe("t", () => {
  it("starts in Portuguese and follows the chosen language", () => {
    expect(DEFAULT_LOCALE).toBe("pt-PT")
    setLocale("en-GB")
    expect(t("Save")).toBe("Save")
  })
})

describe("cycleText", () => {
  it("shows the English month names of a cycle label in Portuguese", () => {
    setLocale("pt-PT")
    expect(cycleText("Cycle: 15 Dec - Present")).toBe("15 Dez - Hoje")
    expect(cycleText("Monthly: January 2027")).toBe("Janeiro 2027")
    expect(cycleText("Monthly: March 2027")).toBe("Março 2027")
    setLocale("en-GB")
    expect(cycleText("Cycle: 15 Dec - 14 Jan")).toBe("15 Dec - 14 Jan")
    setLocale(DEFAULT_LOCALE)
  })
})

describe("dec", () => {
  it("writes the cents with a comma in Portuguese, grouping only from ten thousand", () => {
    expect(dec(29.4)).toBe("29,40")
    expect(dec(1234.5)).toBe("1234,50")
    expect(dec(16158, 0).replace(/\s/g, " ")).toBe("16 158")
    expect(dec(0.945, 1)).toBe("0,9")
  })

  it("keeps the point in English", () => {
    setLocale("en-GB")
    expect(dec(29.4)).toBe("29.40")
  })
})
