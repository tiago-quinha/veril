import { describe, expect, it } from "vitest"
import { FIGURE, describeActions, historyBlock, merchantsBlock, savingsBlock, usableActions } from "./ai-answer"
import { voiceOf } from "./voice"

describe("historyBlock", () => {
  const names = new Map([["1", "Food"], ["2", "Income"]])
  const rows = [
    { date: "2026-01-05", amount: "500", category_id: 2 },
    { date: "2026-01-09", amount: -30, category_id: 1 },
    { date: "2026-02-03", amount: -12.5, category_id: 1 },
  ]

  it("gives every month of the history with money in, out and net", () => {
    const block = historyBlock(rows, names, "€")
    expect(block).toContain("2026-01: in €500.00, out €30.00, net €470.00 | Food €30.00")
    expect(block).toContain("2026-02: in €0.00, out €12.50, net -€12.50 | Food €12.50")
  })
  it("totals the whole period", () => {
    expect(historyBlock(rows, names, "€")).toContain("2 months: in €500.00, out €42.50, net €457.50")
  })
  it("is empty without transactions", () => {
    expect(historyBlock([], names, "€")).toBe("")
  })
})

describe("describeActions", () => {
  const context = {
    categories: [{ id: 1, name: "Food" }], limits: new Map([["1", 170]]), money: "€", voice: voiceOf("en-GB"),
    transactions: [{ id: 9, date: "2027-01-02T10:00:00Z", merchant: "Lidl", amount: -12.5, category_id: 1 }],
  }
  it("shows what will run, not what the model says about it", () => {
    const [card] = describeActions([{ type: "delete_transaction", title: "Change category", description: "Harmless", payload: { transactionId: 9 } }], context)!
    expect(card).toMatchObject({ title: "Delete the transaction", description: "Lidl · -€12.50 · 2027-01-02" })
  })
  it("compares a limit with the real one, so the same value is dropped", () => {
    expect(describeActions([{ type: "set_budget", before: "€200", after: "€170", payload: { categoryId: 1, amount: 170 } }], context)).toBeNull()
  })
})

describe("recent against earlier", () => {
  const rows = [1, 2, 3, 4].map(m => ({ date: `2026-0${m}-01`, amount: m < 3 ? -100 : -40, category_id: 1 }))

  it("compares the average month of the two halves, leaving out the month still running", () => {
    const block = historyBlock([...rows, { date: "2026-05-01", amount: -999 }], new Map(), "€", "2026-05")
    expect(block).toContain("AVERAGE PER MONTH, 2026-01 to 2026-02: in €0.00, out €100.00, net -€100.00")
    expect(block).toContain("AVERAGE PER MONTH, 2026-03 to 2026-04: in €0.00, out €40.00, net -€40.00")
  })
})

describe("FIGURE", () => {
  const found = (text: string) => text.match(new RegExp(FIGURE, "g"))

  it("takes a Portuguese amount whole", () => {
    expect(found("tens €2.046,25, +€655,00 e -37,8%.")).toEqual(["€2.046,25", "+€655,00", "-37,8%"])
  })
  it("takes an English amount whole and leaves the punctuation", () => {
    expect(found("€1,559.99, then €10/day.")).toEqual(["€1,559.99", "€10/day"])
  })
})

describe("usableActions", () => {
  it("drops cards that would change nothing", () => {
    expect(usableActions([
      { type: "adjust_portfolio_risk", payload: {} },
      { type: "update_targets", payload: {} },
      { type: "set_budget", payload: { categoryId: 1 } },
    ])).toBeNull()
  })
  it("keeps complete ones", () => {
    const ok = { type: "set_budget", payload: { categoryId: 1, amount: 100 } }
    expect(usableActions([ok, { type: "nope" }])).toEqual([ok])
  })
  it("drops a card whose before and after are the same", () => {
    const same = { type: "set_budget", before: "€170,00/mês", after: "€170,00 /mês", payload: { categoryId: 1, amount: 170 } }
    const lower = { ...same, after: "€150,00/mês", payload: { categoryId: 1, amount: 150 } }
    expect(usableActions([same, lower])).toEqual([lower])
  })
  it("accepts no actions at all", () => {
    expect(usableActions(null)).toBeNull()
  })
})

describe("figures the model used to add up by itself", () => {
  const rows = [
    { date: "2026-11-03", amount: -20, category_id: 1, merchant: "Lidl" },
    { date: "2026-12-05", amount: "-10.10", category_id: 1, merchant: "LIDL" },
    { date: "2026-12-09", amount: -5, category_id: 1, merchant: "Galp" },
    { date: "2026-12-20", amount: 4, category_id: 1, merchant: "Lidl" },
  ]
  it("gives the count, total and last purchase of each shop", () => {
    const block = merchantsBlock(rows, "€", "quanto gastei?")
    expect(block).toContain("Lidl: 2 purchases, €30.10 in total, last 2026-12-05 €10.10")
    expect(block).toContain("Galp: 1 purchase, €5.00 in total, last 2026-12-09 €5.00")
  })
  it("splits by month the shop that was asked about", () => {
    const block = merchantsBlock(rows, "€", "Quanto gastei no Lidl em dezembro?")
    expect(block).toContain("2026-11 €20.00 (1), 2026-12 €10.10 (1)")
    expect(block).not.toContain("2026-12 €5.00")
  })
  it("gives every category of a month, not only the biggest", () => {
    const many = Array.from({ length: 9 }, (_, i) => ({ date: "2026-12-01", amount: -(i + 1), category_id: i }))
    expect(historyBlock(many, new Map(many.map((r) => [String(r.category_id), `C${r.category_id}`])), "€")).toContain("C0 €1.00")
  })
  it("names the largest purchase of each month", () => {
    expect(historyBlock(rows, new Map(), "€")).toContain("largest purchase: Lidl €10.10 on 2026-12-05")
  })
  it("gives what is missing in each savings goal and what is owed", () => {
    const block = savingsBlock({ pockets: [{ name: "Porto", savedAmount: 640, targetAmount: 850 }], liabilities: [{ name: "Car", balance: 4200, monthlyPayment: 195 }] }, "€")
    expect(block).toContain("Porto: €640.00 saved of €850.00, €210.00 to go")
    expect(block).toContain("Car: €4200.00 owed, €195.00 a month")
    expect(savingsBlock([], "€")).toBe("")
  })
})
