import { describe, expect, it } from "vitest"
import { buildDemoData, DEMO_CATEGORIES } from "./demo-seed"
import { isDemoUser } from "./demo"

const now = new Date("2027-01-01T12:00:00Z")
const ids = Object.fromEntries(DEMO_CATEGORIES.map((c, i) => [c.name, i + 1]))
const data = buildDemoData("user-1", ids, now)

describe("demo data", () => {
  it("never dates a transaction in the future and has five salaries", () => {
    expect(data.expenses.every((e) => e.date <= "2027-01-01")).toBe(true)
    expect(data.expenses.filter((e) => e.merchant === "SALARY DEPOSIT")).toHaveLength(5)
  })

  it("gives every row to the new user and only uses seeded categories", () => {
    const rows = [...data.expenses, ...data.budgets, ...data.balances, ...data.assets, ...data.snapshots, ...data.rules]
    expect(rows.every((r) => r.user_id === "user-1")).toBe(true)
    expect(data.expenses.every((e) => e.category_id === null || e.category_id > 0)).toBe(true)
    expect(data.budgets.every((b) => b.category_id > 0 && b.month >= 1 && b.month <= 12)).toBe(true)
  })

  // profiles.username is unique, so two visitors must never share one
  it("gives each account its own username", () => {
    expect(buildDemoData("aaaaaaaa-1", ids, now).profile.username).not.toBe(buildDemoData("bbbbbbbb-2", ids, now).profile.username)
  })

  it("is only a demo when the server said so", () => {
    expect(isDemoUser({ app_metadata: { demo: true } })).toBe(true)
    expect(isDemoUser({ app_metadata: {} })).toBe(false)
    expect(isDemoUser(null)).toBe(false)
  })
})
