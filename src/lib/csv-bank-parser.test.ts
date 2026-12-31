import { describe, expect, it } from "vitest"
import { disambiguateSignBySemantics, parseMultiLineStatement, parseUniversalCsv } from "./csv-bank-parser"

function parse(...lines: string[]) {
  const result = parseUniversalCsv(lines.join("\n"))
  if (!result) throw new Error("The statement was not recognised")
  return result
}

const amounts = (result: { transactions: { amount: number }[] }) => result.transactions.map((t) => t.amount)

describe("parseUniversalCsv amounts", () => {
  it("reads signed amounts with a decimal point", () => {
    const result = parse("Date,Description,Amount", "2026-08-01,Shop,-12.50", "2026-08-02,Employer,1500.00")
    expect(amounts(result)).toEqual([-12.5, 1500])
    expect(result.transactions.map((t) => t.isIncome)).toEqual([false, true])
  })

  it("reads US and European thousands separators", () => {
    const result = parse('Date;Description;Amount', "01/08/2026;Rent;-1.234,56", "02/08/2026;Car;-1,234.56", "03/08/2026;Coffee;-1,20 €")
    expect(amounts(result)).toEqual([-1234.56, -1234.56, -1.2])
  })

  it("reads accounting parentheses as negative", () => {
    expect(amounts(parse("Date,Description,Amount", "2026-08-01,Fee,(45.00)"))).toEqual([-45])
  })

  it("keeps a delimiter inside quotes as part of the value", () => {
    const result = parse("Date,Description,Amount", '2026-08-01,"Shop, Lisbon","-1,234.56"')
    expect(result.transactions[0]).toMatchObject({ merchant: "Shop, Lisbon", amount: -1234.56 })
  })

  it("turns debit and credit columns into signed amounts", () => {
    const result = parse("Date,Description,Debit,Credit", "2026-08-01,Shop,20.00,", "2026-08-02,Employer,,100.00")
    expect(amounts(result)).toEqual([-20, 100])
  })

  it("applies a direction column to unsigned amounts", () => {
    const result = parse("Datum;Naam / Omschrijving;Af Bij;Bedrag", "20260801;Winkel;Af;10,00", "20260802;Werkgever;Bij;25,00")
    expect(amounts(result)).toEqual([-10, 25])
  })

  it("returns null when there is no bank header", () => {
    expect(parseUniversalCsv("hello\nworld")).toBeNull()
  })

  it("reads thousands separators without decimals", () => {
    const rows = ["-1,234", "-1,234,567", "-1.234.567", "-12,50", "-0,125"].map((a) => `2026-08-01;Rent;${a}`)
    expect(amounts(parse("Date;Description;Amount", ...rows))).toEqual([-1234, -1234567, -1234567, -12.5, -0.125])
  })

  it("keeps rows whose debit column is negative", () => {
    const result = parse("Date,Description,Debit,Credit", "2026-08-01,Shop,-20.00,", "2026-08-02,Employer,,100.00")
    expect(amounts(result)).toEqual([-20, 100])
  })
})

describe("parseUniversalCsv balances", () => {
  it("works out the signs of unsigned amounts from the running balance", () => {
    const result = parse(
      "Date,Description,Amount,Balance",
      "2026-08-01,Compra Shop,50.00,950.00",
      "2026-08-02,ACME,200.00,1150.00",
      "2026-08-03,ACME,30.25,1119.75",
    )
    expect(amounts(result)).toEqual([-50, 200, -30.25])
    expect(result).toMatchObject({ initialBalance: 1000, closingBalance: 1119.75, parityReconciled: true })
  })

  it("handles a statement with the newest row first", () => {
    const result = parse(
      "Date,Description,Amount,Balance",
      "2026-08-03,ACME,30.25,1119.75",
      "2026-08-02,ACME,200.00,1150.00",
      "2026-08-01,Compra Shop,50.00,950.00",
    )
    expect(amounts(result)).toEqual([-30.25, 200, -50])
    expect(result).toMatchObject({ initialBalance: 1000, closingBalance: 1119.75, parityReconciled: true })
  })

  it("reads a negative debit as a reversal when other debits are positive", () => {
    const result = parse("Date,Description,Debit,Credit", "2026-08-01,Shop,20.00,", "2026-08-02,Shop refund,-20.00,")
    expect(amounts(result)).toEqual([-20, 20])
  })

  it("keeps income on the oldest row when only the columns give its direction", () => {
    const result = parse("Date,Description,Debit,Credit,Balance", "2026-08-01,ACME LDA,,1500.00,2000.00", "2026-08-02,Shop,50.00,,1950.00")
    expect(amounts(result)).toEqual([1500, -50])
    expect(result.initialBalance).toBe(500)
  })

  it("keeps the sign of income on the oldest row", () => {
    const result = parse("Date,Description,Amount,Balance", "2026-08-01,ACME LDA,1500.00,2000.00", "2026-08-02,Shop,-50.00,1950.00")
    expect(amounts(result)).toEqual([1500, -50])
    expect(result).toMatchObject({ initialBalance: 500, closingBalance: 1950, parityReconciled: true })
  })
})

describe("parseMultiLineStatement", () => {
  it("reads transactions that span several lines", () => {
    const result = parseMultiLineStatement(
      ["19 jun. 2026", "D. valor: 19 jun. 2026", "Compra Mercado", "-25,50 €", "974,50 €", "20 jun. 2026", "Ordenado", "1.200,00 €", "2.174,50 €"].join("\n"),
    )
    expect(result && amounts(result)).toEqual([-25.5, 1200])
    expect(result).toMatchObject({ initialBalance: 1000, closingBalance: 2174.5, parityReconciled: true })
  })
})

describe("disambiguateSignBySemantics", () => {
  it.each([
    ["Compra Supermercado", 20, -20],
    ["Salary August", 1500, 1500],
    ["João +20€", -20, 20],
    ["ACME", 20, -20],
  ])("reads %s", (text, raw, expected) => {
    expect(disambiguateSignBySemantics(text, raw)).toBe(expected)
  })
})
