import { expect, it } from "vitest"
import { showDecimal, toPlainDecimal } from "./decimal-input"

it("understands a comma whatever the browser's language", () => {
  const typed: [string, string][] = [["50,5", "50.5"], ["50.5", "50.5"], ["1.250,50", "1250.50"], ["1,250.50", "1250.50"], ["50,", "50."], ["-3,2", "-3.2"], ["€ 12", "12"], ["", ""]]
  for (const [text, plain] of typed) expect(toPlainDecimal(text), text).toBe(plain)
})
it("shows it back the way the person writes", () => {
  expect(showDecimal("50.5", "pt-PT")).toBe("50,5")
  expect(showDecimal("50.5", "en-GB")).toBe("50.5")
})
