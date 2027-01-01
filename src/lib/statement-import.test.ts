import { describe, expect, it } from "vitest"
import { parseUniversalCsv } from "./csv-bank-parser"
import { findAlreadySaved, openingBalance } from "./statement-import"

const line = (date: string, amount: number, balance?: number) => ({ date: `${date}T00:00:00.000Z`, amount, balance })

describe("findAlreadySaved", () => {
  it("recognises what the phone already captured, even when the bank books it later", () => {
    const saved = [{ date: "2027-01-02T18:20:00Z", amount: "-50.00" }, { date: "2027-01-03T09:00:00Z", amount: -30 }]
    expect([...findAlreadySaved([line("2027-01-04", -50), line("2027-01-03", -30), line("2027-01-04", -12)], saved)]).toEqual([0, 1])
  })
  it("recognises the whole file the second time", () => {
    const file = [line("2027-01-02", -1.2), line("2027-01-02", -1.2), line("2027-01-03", 900)]
    expect(findAlreadySaved(file, file).size).toBe(3)
  })
  it("keeps the second of two equal purchases when only one was saved, and the same amount a week later", () => {
    expect(findAlreadySaved([line("2027-01-02", -1.2), line("2027-01-02", -1.2)], [{ date: "2027-01-02", amount: -1.2 }]).size).toBe(1)
    expect(findAlreadySaved([line("2027-01-10", -1.2)], [{ date: "2027-01-02", amount: -1.2 }]).size).toBe(0)
  })
})

describe("openingBalance", () => {
  it("is dated on the first movement, not on the month of the last", () => {
    const csv = parseUniversalCsv("Data;Descrição;Valor;Saldo\n15/12/2026;ORDENADO;1000,00;2000,00\n16/12/2026;Renda;-600,00;1400,00\n05/01/2027;Lidl;-50,00;1350,00")!
    expect(openingBalance(csv.transactions, csv.initialBalance)).toEqual({ date: "2026-12-15", amount: 1000 })
  })
  it("accepts an overdrawn account, and says nothing when there is no balance", () => {
    expect(openingBalance([line("2027-01-02", -10, -60)], -50)).toEqual({ date: "2027-01-02", amount: -50 })
    expect(openingBalance([line("2027-01-02", -10)], 0)).toBeNull()
  })
})

describe("Revolut export", () => {
  const head = "Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance\n"
  it("leaves out what was reverted or is pending, adds the fee and keeps the bank's signs", () => {
    const csv = parseUniversalCsv(head + [
      "CARD_PAYMENT,Current,2027-01-02 10:00:00,2027-01-03 10:00:00,Lidl,-12.50,0.00,EUR,COMPLETED,187.50",
      "CARD_PAYMENT,Current,2027-01-02 11:00:00,,Zara,-25.00,0.00,EUR,REVERTED,",
      "CARD_PAYMENT,Current,2027-01-04 11:00:00,,Fnac,-9.00,0.00,EUR,PENDING,",
      "ATM,Current,2027-01-03 12:00:00,2027-01-03 12:00:00,Cash,-20.00,1.00,EUR,COMPLETED,166.50",
    ].join("\n"))!
    expect(csv.transactions.map((t) => [t.merchant, t.amount])).toEqual([["Lidl", -12.5], ["Cash", -21]])
  })
})
