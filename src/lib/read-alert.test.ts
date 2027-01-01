import { describe, expect, it } from "vitest"
import { notPaid, readAlert } from "./read-alert"

const read = (title: string, text: string) => {
  const r = readAlert(title, text)
  return r && [r.amount, r.flow, r.merchant]
}

describe("readAlert", () => {
  // Santander is the wording seen on a real phone; the others follow public examples or the bank's usual phrasing
  it.each([
    ["Santander", "Débito(saída) no valor de EUR 8,90 na conta 0003.12345678901", 8.9, "outflow", null],
    ["Santander", "Crédito(entrada) no valor de EUR 600,00 na conta 0003.12345678901", 600, "inflow", null],
    ["Revolut", "You spent €12.50 at Starbucks", 12.5, "outflow", "Starbucks"],
    ["Pingo Doce", "Paid €42,90 with card •••• 1234", 42.9, "outflow", "Pingo Doce"],
    ["Revolut", "Você gastou €12,50 em Padaria Central com Apple Pay", 12.5, "outflow", "Padaria Central"],
    ["Revolut", "Pagaste 1.250,99 € em Worten", 1250.99, "outflow", "Worten"],
    ["Revolut", "You received €150.00 from Alex Silva", 150, "inflow", "Alex Silva"],
    ["Revolut", "You paid 1,250.99 EUR to Airbnb", 1250.99, "outflow", "Airbnb"],
    ["N26", "€12,90 spent at Rewe", 12.9, "outflow", "Rewe"],
    ["Millennium bcp", "Compra de 15,30 EUR em CONTINENTE FARO com o cartão *1234. Saldo disponível: 812,40 EUR", 15.3, "outflow", "CONTINENTE FARO"],
    ["ActivoBank", "Compra com o cartão 1234 no valor de 7,20€ em Padaria Nova às 10:45", 7.2, "outflow", "Padaria Nova"],
    ["Caixadirecta", "Compra 23,45 EUR LIDL AGRADECE no cartão terminado em 4821", 23.45, "outflow", null],
    ["MB WAY", "Recebeu 10,00 € de JOAO EXEMPLO", 10, "inflow", "JOAO EXEMPLO"],
    ["MB WAY", "Enviaste 5 € para Maria", 5, "outflow", "Maria"],
    ["BPI", "Pagamento de 32,00 EUR efetuado com o seu cartão de crédito em FNAC COLOMBO", 32, "outflow", "FNAC COLOMBO"],
  ])("%s: %s", (title, text, amount, flow, merchant) => {
    expect(read(title, text)).toEqual([amount, flow, merchant])
  })

  it("never takes a card number, a time or a code for the amount", () => {
    expect(read("Banco", "Compra com cartão 4821 às 14:30")).toBeNull()
    expect(read("Banco", "O seu código é 482913")).toBeNull()
  })
  it.each([
    "Compra de 12,50 € em Amazon recusada por saldo insuficiente",
    "Your payment of €12.50 at Amazon was declined",
    "Joana pediu-te 10,00 €",
    "Autorize a compra de 49,99 EUR em Amazon",
    "Pagamento de 30,00 € agendado para 05/01",
  ])("knows nothing was paid: %s", (text) => {
    expect(notPaid(text)).toBe(true)
    expect(read("Banco", text)).toBeNull()
  })
  it("does not mistake an authorised purchase for a request", () => {
    expect(read("BPI", "Compra autorizada de 12,50 EUR em Amazon")).toEqual([12.5, "outflow", "Amazon"])
  })
  it("says nothing when there is money but no movement", () => {
    expect(read("Banco", "O seu saldo é 812,40 EUR")).toBeNull()
    expect(read("Banco", "Crédito pessoal até 5.000 €. Peça já")).toBeNull()
  })
})
