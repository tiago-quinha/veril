import { afterEach, describe, expect, it } from "vitest"
import { DEFAULT_LOCALE, setLocale, t, translate } from "./i18n"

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

describe("t", () => {
  it("starts in Portuguese and follows the chosen language", () => {
    expect(DEFAULT_LOCALE).toBe("pt-PT")
    setLocale("en-US")
    expect(t("Save")).toBe("Save")
  })
})
