import { enrichMerchant } from "./merchant-enrichment"

/** Whether a description is the same merchant as `target`. Salaries match on the paycheck word. */
export function sameMerchantAs(target: string, paycheckKeyword?: string | null) {
  const word = (paycheckKeyword || "").trim().toLowerCase()
  const isPay = word !== "" && word !== "monthly" && target.toLowerCase().includes(word)
  const name = enrichMerchant(target).displayName.toLowerCase()
  return (other: string) =>
    isPay ? (other || "").toLowerCase().includes(word) : enrichMerchant(other).displayName.toLowerCase() === name
}
