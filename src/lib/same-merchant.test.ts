import { describe, expect, it } from "vitest"
import { sameMerchantAs } from "./same-merchant"

describe("sameMerchantAs", () => {
  const rows = ["ORDENADO DE DELOITTE DELIVERY CENTER S.A.-53591879", "DELOITTE", "Deloitte", "Lidl", "LIDL"]

  it("counts every salary, however the bank wrote it", () => {
    expect(rows.filter(sameMerchantAs("Deloitte", "DELOITTE"))).toHaveLength(3)
  })

  it("keeps other merchants matched by name", () => {
    expect(rows.filter(sameMerchantAs("lidl", "DELOITTE"))).toEqual(["Lidl", "LIDL"])
  })

  it("does not lump everything together for calendar cycles", () => {
    expect(rows.filter(sameMerchantAs("Lidl", "MONTHLY"))).toEqual(["Lidl", "LIDL"])
    expect(rows.filter(sameMerchantAs("Lidl", ""))).toEqual(["Lidl", "LIDL"])
  })
})
