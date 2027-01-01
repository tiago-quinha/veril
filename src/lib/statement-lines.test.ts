import { describe, expect, it } from "vitest"
import { parseMultiLineStatement, parseUniversalCsv } from "./csv-bank-parser"
import { parseStatementLines } from "./statement-lines"

// The column layout of each bank, with invented names and numbers. Three spaces part the columns, as the PDF reader writes them.
const page = (...rows: string[][]) => rows.map((cells) => cells.join("   ")).join("\n")
const now = new Date("2027-01-02T12:00:00Z")
const read = (text: string) => {
  const result = parseStatementLines(text, undefined, now)
  return result && { rows: result.transactions.map((t) => [t.date.slice(0, 10), t.merchant, t.amount]), open: result.initialBalance }
}

const banks: Record<string, { text: string; rows: [string, string, number][]; open?: number }> = {
  "novobanco (dd.mm.aa, débito e crédito)": {
    text: page(["CONTA 360° - DO nº 0001 2345 6789 de 01.09.2026 a 01.10.2026"], ["Data", "Descritivo", "Débito", "Crédito", "Saldo (Euros)"],
      ["01.09.26", "SALDO ANTERIOR", "1.000,00"], ["02.09.26", "Compra Mb Cartão ****111* Mercearia", "25,50", "974,50"], ["Lisboa"],
      ["05.09.26", "Transferência de Exemplo Lda", "2.000,00", "2.974,50"], ["01.10.26", "SALDO CONTABILÍSTICO", "2.974,50"],
      ["CONTA 360° POUPANCA nº 0001 2345 0000"], ["01.09.26", "SALDO ANTERIOR", "0,00"], ["03.09.26", "Reforço", "50,00", "50,00"]),
    rows: [["2026-09-02", "Compra Mb Cartão ****111* Mercearia", -25.5], ["2026-09-05", "Transferência de Exemplo Lda", 2000]], open: 1000,
  },
  "ActivoBank (mm.dd, milhares com espaço)": {
    text: page(["BIC/SWIFT: ACTVPTPL"], ["EXTRATO DE 2026/10/01 A 2026/10/29"], ["DATA VALOR", "DESCRITIVO", "DEBITO", "CREDITO", "SALDO"],
      ["SALDO INICIAL", "3 076.12"], ["10.04 10.02", "COMPRA 1234 CAFE EXEMPLO", "85.88", "2 990.24"], ["A TRANSPORTAR", "2 990.24"], ["TRANSPORTE", "2 990.24"],
      ["10.25", "10.25", "TRANSFERENCIA - VENCIMENTO", "2 383.00", "5 373.24"], ["SALDO FINAL", "5 373.24"]),
    rows: [["2026-10-04", "COMPRA 1234 CAFE EXEMPLO", -85.88], ["2026-10-25", "TRANSFERENCIA - VENCIMENTO", 2383]], open: 3076.12,
  },
  "Millennium (mm.dd, a atravessar o ano)": {
    text: page(["BIC/SWIFT: BCOMPTPL"], ["EXTRATO DE 2025/12/16 A 2026/01/05"], ["SALDO INICIAL", "100.00"], ["12.16", "12.14", "COMPRA 1234 LIVRARIA", "10.00", "90.00"],
      ["12.30", "12.30", "TRF MB WAY DE AMIGO", "5.50", "95.50"], ["1.02", "1.02", "PORTAGEM", "1 000.00", "-904.50"], ["SALDO FINAL", "-904.50"]),
    rows: [["2025-12-16", "COMPRA 1234 LIVRARIA", -10], ["2025-12-30", "TRF MB WAY DE AMIGO", 5.5], ["2026-01-02", "PORTAGEM", -1000]], open: 100,
  },
  "Santander (dd-mm, um só valor sem sinal)": {
    text: page(["Extrato de 2026-12-01 a 2026-12-31"], ["Saldo Inicial", "EUR", "1.200,00"], ["05-12", "06-12", "PAG.CTA.CARTAO 1234", "150,25", "1.049,75"],
      ["20-12", "20-12", "DEPÓSITO NUMERÁRIO", "300,00", "1.349,75"], ["Saldo Contabilístico Final EUR", "1.349,75"]),
    rows: [["2026-12-05", "PAG.CTA.CARTAO 1234", -150.25], ["2026-12-20", "DEPÓSITO NUMERÁRIO", 300]], open: 1200,
  },
  "BPI (dd/mm)": {
    text: page(["Período", "De 01/12/2026 a 31/12/2026"], ["SALDO ANTERIOR CONTABILISTICO", "2 500,00"], ["03/12", "03/12", "COMPRA ELEC 1234 LOJA", "-1 100,00", "1 400,00"],
      ["28/12", "28/12", "TRF CR SEPA+ DE EXEMPLO", "600,00", "2 000,00"], ["SALDO ACTUAL CONTABILISTICO", "2 000,00"]),
    rows: [["2026-12-03", "COMPRA ELEC 1234 LOJA", -1100], ["2026-12-28", "TRF CR SEPA+ DE EXEMPLO", 600]], open: 2500,
  },
  "Montepio (datas ISO, sinal no fim)": {
    text: page(["Período : 2026-12-01 a 2026-12-31"], ["Saldo Inicial", "1.000,00", "EUR"], ["2026-12-01", "2026-12-01", "FECHO TPA 01234567 001", "101,87+", "1.101,87+", "EUR"],
      ["2026-12-02", "2026-12-01", "COMISSAO TPA", "1,87-", "1.100,00+", "EUR"]),
    rows: [["2026-12-01", "FECHO TPA 01234567 001", 101.87], ["2026-12-02", "COMISSAO TPA", -1.87]], open: 1000,
  },
  "Montepio online (mais recente primeiro)": {
    text: page(["Data Mov.", "Data Valor", "Descrição", "Importância", "Saldo Cont."], ["2026-12-02", "2026-12-01", "COMISSAO", "-1,87", "1.100,00"], ["2026-12-01", "2026-12-01", "TR-EXEMPLO LDA", "101,87", "1.101,87"]),
    rows: [["2026-12-02", "COMISSAO", -1.87], ["2026-12-01", "TR-EXEMPLO LDA", 101.87]],
  },
  "Caixa Geral de Depósitos (datas ISO)": {
    text: page(["Saldo Anterior", "5.000,00"], ["2026-12-01", "2026-12-01", "TRF EXEMPLO SILVA", "22,60", "5.022,60"], ["2026-12-02", "2026-11-30", "COB PAG SERV 10001", "-1.022,60", "4.000,00"], ["Saldo contabilístico", "4.000,00"]),
    rows: [["2026-12-01", "TRF EXEMPLO SILVA", 22.6], ["2026-12-02", "COB PAG SERV 10001", -1022.6]], open: 5000,
  },
  "Crédito Agrícola (coluna D ou C)": {
    text: page(["De: 01/12/2026"], ["A: 31/12/2026"], ["02/12/2026", "02/12/2026", "Transferência", "ORDENADO EXEMPLO", "900,00 EUR", "C", "1.000,00 EUR"], ["05/12/2026", "05/12/2026", "Compra", "LOJA EXEMPLO", "40,00 EUR", "D", "960,00 EUR"]),
    rows: [["2026-12-02", "Transferência ORDENADO EXEMPLO", 900], ["2026-12-05", "Compra LOJA EXEMPLO", -40]],
  },
}

describe("parseStatementLines", () => {
  for (const [bank, { text, rows, open }] of Object.entries(banks)) {
    it(`reads ${bank}`, () => {
      const result = read(text)
      expect(result?.rows).toEqual(rows)
      if (open !== undefined) expect(result?.open).toBe(open)
      // The readers tried before this one must leave it alone
      expect(parseUniversalCsv(text)).toBeNull()
      expect(parseMultiLineStatement(text)).toBeNull()
    })
    it(`reads ${bank} pasted with single spaces`, () => {
      expect(read(text.replace(/ {2,}/g, " "))?.rows).toEqual(rows)
    })
  }
  it("finds nothing in ordinary text", () => {
    expect(read("Olá, amanhã às 10.30 falamos.\nAbraço")).toBeNull()
  })
})
