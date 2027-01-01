import { describe, expect, it } from "vitest"
import { sameMerchantAs } from "./same-merchant"

describe("sameMerchantAs", () => {
  const rows = ["ORDENADO DE EMPRESA EXEMPLO S.A.-12345678", "EMPRESA EXEMPLO", "Empresa Exemplo", "Lidl", "LIDL"]

  it("counts every salary, however the bank wrote it", () => {
    expect(rows.filter(sameMerchantAs("Empresa Exemplo", "EMPRESA EXEMPLO"))).toHaveLength(3)
  })

  it("keeps other merchants matched by name", () => {
    expect(rows.filter(sameMerchantAs("lidl", "EMPRESA EXEMPLO"))).toEqual(["Lidl", "LIDL"])
  })

  it("does not lump everything together for calendar cycles", () => {
    expect(rows.filter(sameMerchantAs("Lidl", "MONTHLY"))).toEqual(["Lidl", "LIDL"])
    expect(rows.filter(sameMerchantAs("Lidl", ""))).toEqual(["Lidl", "LIDL"])
  })
})
