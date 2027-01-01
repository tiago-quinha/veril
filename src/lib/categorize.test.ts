import { describe, expect, it } from "vitest"
import { DEFAULT_CATEGORIES } from "./default-categories"
import { guessCategory, isSalary, matchRule } from "./categorize"

const mine = DEFAULT_CATEGORIES.map((c, i) => ({ id: i + 1, name: c.name }))
const english = ["Food", "Gas", "Transport", "Bills", "Entertainment", "Clothing", "Shopping", "Income"].map((name, id) => ({ id, name }))
const name = (merchant: string, list = mine) => guessCategory(merchant, list)?.name ?? null

describe("guessCategory", () => {
  it("places the usual Portuguese merchants in a new account", () => {
    expect(name("COMPRA *1234 PINGO DOCE FARO PENHFARO")).toBe("Supermercado")
    expect(name("MCDONALDS FARO")).toBe("Restauração e cafés")
    expect(name("GALP LOULE")).toBe("Transportes")
    expect(name("EDP COMERCIAL")).toBe("Casa e contas")
    expect(name("NETFLIX.COM")).toBe("Subscrições")
    expect(name("Worten Online")).toBe("Compras")
    expect(name("FARMÁCIA CENTRAL")).toBe("Saúde")
  })
  it("leaves what it does not know without a category", () => {
    expect(name("VEIGA E SEABRA SA")).toBeNull()
    expect(name("Transaction via Santander")).toBeNull()
  })
  it("tells Uber Eats from Uber and does not match inside other words", () => {
    expect(name("UBER *EATS LISBOA")).toBe("Restauração e cafés")
    expect(name("UBER TRIP")).toBe("Transportes")
    expect(name("BUSINESS CENTER")).toBeNull()
    expect(name("PAGAMENTOS DIVERSOS")).toBeNull()
  })
  it("uses the person's own names", () => {
    expect(name("GALP", english)).toBe("Gas")
    expect(name("EDP", english)).toBe("Bills")
    expect(name("ZARA FARO", english)).toBe("Clothing")
  })
})

describe("matchRule", () => {
  const rules = [{ keyword: "uber", category_id: 1 }, { keyword: "Uber Eats", category_id: 2 }, { keyword: "", category_id: 3 }]
  it("prefers the most specific rule, whatever the order", () => {
    expect(matchRule("UBER EATS LISBOA", rules)?.category_id).toBe(2)
    expect(matchRule("UBER TRIP", rules)?.category_id).toBe(1)
  })
  it("ignores accents and empty keywords", () => {
    expect(matchRule("PADARIA SÃO JOÃO", [{ keyword: "sao joao", category_id: 9 }])?.category_id).toBe(9)
    expect(matchRule("LIDL", rules)).toBeUndefined()
  })
})

describe("isSalary", () => {
  it("knows the person's own keyword and the usual words", () => {
    expect(isSalary("TRF DE ACME LDA", 900, "Acme")).toBe(true)
    expect(isSalary("VENCIMENTO DEZ", 900, "")).toBe(true)
  })
  it("does not take a large transfer from a friend, or a payment, for a salary", () => {
    expect(isSalary("TRF DE JOAO", 700, "Acme")).toBe(false)
    expect(isSalary("ACME LOJA", -20, "Acme")).toBe(false)
  })
})
