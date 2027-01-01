import { afterEach, describe, expect, it } from "vitest"
import { cycleText, DEFAULT_LOCALE, resolveLocale, setLocale, t, translate } from "./i18n"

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
    expect(cycleText("Cycle: 15 Dec - Present")).toBe("15 Dez - Present")
    setLocale("en-GB")
    expect(cycleText("Cycle: 15 Dec - 14 Jan")).toBe("15 Dec - 14 Jan")
    setLocale(DEFAULT_LOCALE)
  })
})
