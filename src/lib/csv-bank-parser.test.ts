import { describe, expect, it } from "vitest"
import { decodeStatement, disambiguateSignBySemantics, parseFlexibleAmount, parseMultiLineStatement, parseUniversalCsv, reconcileParsedTransactions, STATEMENT_LINE } from "./csv-bank-parser"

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

describe("statement import mistakes found in the audit", () => {
  it("does not read a Designação column as a debit/credit flag", () => {
    const r = parse("Data;Designação;Montante", "01/01/2027;CONTINENTE;-23,40", "02/01/2027;DELOITTE;2.100,00")
    expect(amounts(r)).toEqual([-23.4, 2100])
    expect(r.transactions[0].merchant).toBe("CONTINENTE")
  })

  it("never lets the running balance flip a sign the bank wrote", () => {
    const r = parse("Data;Descrição;Montante;Saldo", "05/01/2027;CAFE;-10,00;90,00", "05/01/2027;PADARIA;-5,00;100,00")
    expect(amounts(r)).toEqual([-10, -5])
  })

  it("keeps the sign the AI gave when nothing says it is money out", () => {
    expect(disambiguateSignBySemantics("DELOITTE CONSULTING 2100", 2100, "keep")).toBe(2100)
    expect(disambiguateSignBySemantics("Compra PINGO DOCE", 20, "keep")).toBe(-20)
  })

  it("trusts signs it is told are explicit, even when all are money in", () => {
    const txs = [{ id: "1", date: "2027-01-01", merchant: "DELOITTE", raw_text: "DELOITTE", amount: 2100, isIncome: true, category_id: null, checked: true }]
    expect(reconcileParsedTransactions(txs as any, 0, true).transactions[0].amount).toBe(2100)
  })

  it("reads pasted amounts with a dot decimal or a space between thousands", () => {
    const amountIn = (line: string) => parseFlexibleAmount(line.match(STATEMENT_LINE)![3])
    expect(amountIn("05-01-2027 UBER TRIP 12.50")).toBe(12.5)
    expect(amountIn("05/01/2027 RENDA CASA -1 234,56")).toBe(-1234.56)
    expect(amountIn("05-01-2027 PINGO DOCE 1.234,56 EUR")).toBe(1234.56)
    expect(amountIn("05-01 05-01 COMPRA 1234 CONTINENTE 23,40 1 500,00")).toBe(23.4)
  })

  it("reads bank files saved in the old Windows encoding", () => {
    const latin1 = new Uint8Array([68, 233, 98, 105, 116, 111])
    expect(decodeStatement(latin1)).toBe("Débito")
    expect(decodeStatement(new TextEncoder().encode("Débito"))).toBe("Débito")
  })
})
