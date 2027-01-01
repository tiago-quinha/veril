import { describe, expect, it } from "vitest"
import { DEFAULT_CATEGORIES, findCategory } from "./default-categories"

const list = (...names: string[]) => names.map((name) => ({ name }))

describe("default categories", () => {
  it("are created in Portuguese", () => {
    expect(DEFAULT_CATEGORIES.map((c) => c.name)).toContain("Supermercado")
    expect(DEFAULT_CATEGORIES.map((c) => c.name)).toContain("Rendimentos")
  })

  it("finds a category by what it is for, in either language", () => {
    expect(findCategory(list("Lazer"), "Entertainment")?.name).toBe("Lazer")
    expect(findCategory(list("Transport & Fuel"), "Transport")?.name).toBe("Transport & Fuel")
    expect(findCategory(list("Supermercado"), "Food")?.name).toBe("Supermercado")
    expect(findCategory(list("Casa e contas"), "Utilities")?.name).toBe("Casa e contas")
  })

  it("prefers the user's own exact name and gives nothing when there is none", () => {
    expect(findCategory(list("Supermercado", "Food"), "Food")?.name).toBe("Food")
    expect(findCategory(list("Viagens"), "Food")).toBeUndefined()
  })
})
