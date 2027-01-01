import { describe, expect, it, vi } from "vitest"
const ai = vi.hoisted(() => vi.fn())
vi.mock("./ai-bridge", () => ({ generateAIContent: ai }))
import { evaluateNotificationLayers } from "./notification-filter-engine"

const run = (title: string, text: string) => evaluateNotificationLayers({ appName: "pt.bancobpi.mobile", title, text, raw_text: `${title} - ${text}` }, { isProUser: true })

describe("bank alerts without AI", () => {
  it("reads a purchase that also shows the balance, and never the card number", async () => {
    const r = await run("BPI", "Compra com o cartão 4821 de 15,30 EUR em CONTINENTE FARO. Saldo disponível: 812,40 EUR")
    expect(r).toMatchObject({ isAccepted: true, extractedAmount: 15.3, extractedMerchant: "CONTINENTE FARO", flowDirection: "outflow" })
    expect(ai).not.toHaveBeenCalled()
  })
  it("refuses what was not paid and what is only a balance", async () => {
    expect((await run("BPI", "Compra de 12,50 € em Amazon recusada")).isAccepted).toBe(false)
    expect((await run("BPI", "O seu saldo atual é 812,40 EUR")).isAccepted).toBe(false)
  })
  it("asks the AI when it reads like an advert", async () => {
    ai.mockResolvedValueOnce(JSON.stringify({ is_actual_transaction: false }))
    expect((await run("BPI", "Faz uma compra de 50 € em Worten e recebe 5 €")).isAccepted).toBe(false)
    expect(ai).toHaveBeenCalledOnce()
  })
})
