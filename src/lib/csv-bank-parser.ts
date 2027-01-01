/**
 * Veril // Universal Bank CSV Ingestion Engine
 * Deterministic multi-bank CSV parser for Revolut, Wise, N26, Millennium BCP,
 * ActivoBank, Santander, Chase, and generic financial CSV extracts.
 * Zero AI tokens consumed - pure deterministic parsing for all user tiers.
 */

export interface ParsedCsvTransaction {
  id: string
  date: string
  merchant: string
  amount: number
  balance?: number | null
  raw_text: string
  isIncome: boolean
  category_id: number | null
  checked: boolean
}

export interface ParsedCsvResult {
  transactions: ParsedCsvTransaction[]
  initialBalance: number
  closingBalance?: number | null
  startDate: string
  month: number
  year: number
  parityReconciled?: boolean
}

// Multi-Lingual Banking Action Keywords
export const MULTI_LANG_OUTFLOW_KW = [
  'saída', 'saida', 'débito', 'debito', 'levantamento', 'compra', 'pagamento', 'trf.imed. p/', 'transferência p/', 'transferencia p/', 'cargo', 'despesa', 'enviado', 'imposto', 'comissão', 'comissao', 'tarifa', 'anuidade', 'retirada', 'retirado', 'prestação', 'prestacao', 'seguro',
  'outflow', 'exit', 'debit', 'withdrawal', 'charge', 'spent', 'paid out', 'money out', 'expense', 'purchase', 'payment', 'transfer to', 'fee', 'sent', 'bill', 'atm', 'pos purchase', 'direct debit', 'card payment',
  'salida', 'cargo', 'retiro', 'gasto', 'pago', 'transferencia a', 'comisión', 'comision', 'reintegro', 'cuota', 'recibo',
  'sortie', 'débit', 'debit', 'retrait', 'dépense', 'depense', 'achat', 'paiement', 'virement vers', 'frais', 'prélèvement', 'prelevement', 'cotisation',
  'ausgang', 'ausgabe', 'ausgaben', 'lastschrift', 'abhebung', 'kauf', 'zahlung', 'überweisung an', 'uberweisung an', 'soll', 'entnahme', 'gebühr', 'gebuehr', 'kartenzahlung',
  'uscita', 'uscite', 'addebito', 'prelievo', 'spesa', 'acquisto', 'pagamento', 'bonifico a', 'dare', 'rata', 'canone',
  'uitgaand', 'uitgaven', 'af', 'debet', 'opname', 'betaling', 'overboeking naar', 'aankoop', 'kosten', 'pinbetaling'
]

export const MULTI_LANG_INFLOW_KW = [
  'entrada', 'crédito', 'credito', 'depósito', 'deposito', 'ordenado', 'salário', 'salario', 'vencimento', 'recebido', 'reembolso', 'devolução', 'devolucao', 'prémio', 'premio', 'rewards', 'trf.imed. de', 'transferência de', 'transferencia de', 'abono', 'rendimento', 'juros',
  'inflow', 'entry', 'credit', 'deposit', 'income', 'salary', 'payroll', 'paycheck', 'received', 'paid in', 'money in', 'refund', 'reimbursement', 'reward', 'topup', 'top-up', 'transfer from', 'interest', 'cashback', 'dividend',
  'abono', 'ingreso', 'nómina', 'nomina', 'sueldo', 'salario', 'recibido', 'reembolso', 'devolución', 'devolucion', 'intereses', 'dividendo',
  'entrée', 'entree', 'crédit', 'credit', 'dépôt', 'depot', 'revenu', 'salaire', 'paye', 'reçu', 'recu', 'remboursement', 'virement de', 'intérêts',
  'eingang', 'einnahme', 'einnahmen', 'gutschrift', 'einzahlung', 'gehalt', 'lohn', 'erhalten', 'erstattung', 'rückzahlung', 'haben', 'zinsen',
  'entrata', 'entrate', 'accredito', 'deposito', 'stipendio', 'salario', 'ricevuto', 'rimborso', 'bonifico da', 'avere', 'interessi',
  'inkomend', 'inkomsten', 'bij', 'credit', 'storting', 'salaris', 'loon', 'ontvangen', 'terugbetaling', 'rente'
]

// Split CSV line respecting standard RFC 4180 double-quoted strings
function splitCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = []
  let current = ""
  let inQuotes = false

  for (let i = 0; i < line.length; i++) {
    const char = line[i]

    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"'
        i++ // skip escaped quote
      } else {
        inQuotes = !inQuotes
      }
    } else if (char === delimiter && !inQuotes) {
      result.push(current.trim())
      current = ""
    } else {
      current += char
    }
  }
  result.push(current.trim())
  return result
}

// Detect CSV delimiter by counting occurrences in header lines
function detectDelimiter(text: string): string {
  const sampleLines = text.split("\n").filter(l => l.trim().length > 0).slice(0, 5)
  const delimiters = [",", ";", "\t", "|"]
  const counts: Record<string, number> = { ",": 0, ";": 0, "\t": 0, "|": 0 }

  for (const line of sampleLines) {
    for (const d of delimiters) {
      counts[d] += (line.split(d).length - 1)
    }
  }

  let maxDelim = ","
  let maxCount = -1
  for (const d of delimiters) {
    if (counts[d] > maxCount) {
      maxCount = counts[d]
      maxDelim = d
    }
  }

  return maxCount > 0 ? maxDelim : ","
}

// Parse various global date formats into a Date object
function parseFlexibleDate(dateStr: string): { date: Date; year: number; month: number; day: number } | null {
  if (!dateStr) return null
  const cleaned = dateStr.trim().replace(/^["']|["']$/g, "").replace(/[T ].*$/, "") // Strip quotes & ISO time components

  // 1. ISO format: YYYY-MM-DD or YYYY/MM/DD or YYYY.MM.DD
  const isoMatch = cleaned.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})$/)
  if (isoMatch) {
    const year = parseInt(isoMatch[1], 10)
    const month = parseInt(isoMatch[2], 10)
    const day = parseInt(isoMatch[3], 10)
    const d = new Date(Date.UTC(year, month - 1, day))
    if (!isNaN(d.getTime())) return { date: d, year, month, day }
  }

  // 2. Compact numeric format: YYYYMMDD (e.g. Dutch ING 20260814)
  const compactMatch = cleaned.match(/^(\d{4})(\d{2})(\d{2})$/)
  if (compactMatch) {
    const year = parseInt(compactMatch[1], 10)
    const month = parseInt(compactMatch[2], 10)
    const day = parseInt(compactMatch[3], 10)
    const d = new Date(Date.UTC(year, month - 1, day))
    if (!isNaN(d.getTime())) return { date: d, year, month, day }
  }

  // 3. European / UK / LatAm format: DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY
  const euMatch = cleaned.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})$/)
  if (euMatch) {
    const day = parseInt(euMatch[1], 10)
    const month = parseInt(euMatch[2], 10)
    let year = parseInt(euMatch[3], 10)
    if (year < 100) year += 2000 // handle 2-digit years
    
    // Check if month/day might be swapped (e.g. US format where month > 12 is impossible)
    if (month > 12 && day <= 12) {
      const d = new Date(Date.UTC(year, day - 1, month))
      if (!isNaN(d.getTime())) return { date: d, year, month: day, day: month }
    }

    const d = new Date(Date.UTC(year, month - 1, day))
    if (!isNaN(d.getTime())) return { date: d, year, month, day }
  }

  // Fallback to standard JS Date parsing
  const fallback = new Date(dateStr)
  if (!isNaN(fallback.getTime())) {
    return {
      date: fallback,
      year: fallback.getUTCFullYear(),
      month: fallback.getUTCMonth() + 1,
      day: fallback.getUTCDate(),
    }
  }

  return null
}

const AMOUNT = String.raw`\d{1,3}(?:[ \u00a0]\d{3})+,\d{2}|[\d.]+,\d{2}|\d+\.\d{2}`
const CURRENCY = String.raw`(?:\s*(?:EUR|[\w$€£]+))?`

/** One statement line: date, [value date], description, amount, [currency], [running balance]. */
export const STATEMENT_LINE = new RegExp(
  String.raw`^(\d{2}[-\/]\d{2}(?:[-\/]\d{4})?)(?:\s+\d{2}[-\/]\d{2}(?:[-\/]\d{4})?)?\s+(.+?)\s+([+-]?(?:${AMOUNT}))${CURRENCY}(?:\s+(-?(?:${AMOUNT}|\d+))${CURRENCY})?$`,
)

/** Bank exports are usually UTF-8, but several Portuguese banks still write Windows-1252. */
export function decodeStatement(bytes: ArrayBuffer | Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder("windows-1252").decode(bytes)
  }
}

// Parse localized monetary values (handles "-1,234.56", "-1.234,56", "€ 45,00", "(50.00)")
export function parseFlexibleAmount(amountStr: string): number | null {
  if (!amountStr) return null
  let cleaned = amountStr.trim()

  // Handle accounting parentheses (e.g. (100.00) -> -100.00)
  const isAccountingNegative = cleaned.startsWith("(") && cleaned.endsWith(")")
  cleaned = cleaned.replace(/[()]/g, "")

  // Remove currency symbols, non-breaking spaces, and letters
  const hasMinus = cleaned.includes("-") || isAccountingNegative
  cleaned = cleaned.replace(/[^0-9.,]/g, "")

  if (!cleaned) return null

  // Determine decimal separator: if both '.' and ',' exist, the last one is the decimal separator
  const lastDot = cleaned.lastIndexOf(".")
  const lastComma = cleaned.lastIndexOf(",")

  let numVal = 0
  if (lastDot > -1 && lastComma > -1) {
    if (lastDot > lastComma) {
      // e.g. "1,234.56" (US/UK)
      numVal = parseFloat(cleaned.replace(/,/g, ""))
    } else {
      // e.g. "1.234,56" (European)
      numVal = parseFloat(cleaned.replace(/\./g, "").replace(",", "."))
    }
  } else if (/^[1-9]\d{0,2}(,\d{3})+$/.test(cleaned) || /^[1-9]\d{0,2}(\.\d{3}){2,}$/.test(cleaned)) {
    // Thousands separators without decimals: "1,234", "1,234,567" or "1.234.567"
    numVal = parseFloat(cleaned.replace(/[.,]/g, ""))
  } else if (lastComma > -1) {
    // Only comma present: e.g. "12,50" -> 12.50
    numVal = parseFloat(cleaned.replace(",", "."))
  } else {
    // Only dot or raw digits: e.g. "12.50"
    numVal = parseFloat(cleaned)
  }

  if (isNaN(numVal)) return null
  return hasMinus ? -Math.abs(numVal) : Math.abs(numVal)
}

/**
 * Universal CSV Parser for bank exports
 */
export function parseUniversalCsv(
  csvText: string,
  categoryMatcher?: (merchant: string) => number | null
): ParsedCsvResult | null {
  if (!csvText || !csvText.trim()) return null

  const lines = csvText.split(/\r?\n/).map(l => l.trim()).filter(Boolean)
  if (lines.length < 2) return null

  const delimiter = detectDelimiter(csvText)

  // Find header row (usually line 0, but sometimes line 1-3 if metadata precedes it)
  let headerIndex = -1

  // Comprehensive Multi-Lingual Global Banking CSV Column Dictionaries
  const PRIMARY_MERCHANT_HEADERS = [
    "description", "merchant", "payee", "descritivo", "descrição", "descricao",
    "libellé", "libelle", "begünstigter", "beguenstigter", "auftraggeber", "verwendungszweck",
    "empfänger", "empfaenger", "zahlungsempfänger", "causale", "descrizione", "beneficiary",
    "counterparty", "concept", "concepto", "memo", "narrative", "naam / omschrijving", "opis",
    "título", "titulo", "tekst", "text", "tytuł", "motivo", "referencia", "destination", "origin"
  ]
  const FALLBACK_MERCHANT_HEADERS = [
    "name", "details", "payment reference", "reference", "mededelingen", "type", "transaction type",
    "tipo", "documento", "categoria", "category"
  ]

  const DATE_HEADERS = [
    "date", "data", "data operacao", "data operação", "data mov", "data valor", "data contabile",
    "data valuta", "data lancamento", "data lançamento", "started date", "completed date",
    "posting date", "booking date", "value date", "transaction date", "fecha", "fecha valor",
    "buchungstag", "wertstellung", "valuta", "datum", "data operacji", "data waluty",
    "bokföringsdatum", "transaktionsdatum", "kirjauspäivä", "clearing date"
  ]
  const AMOUNT_HEADERS = [
    "amount", "montante", "valor", "importe", "betrag", "amount (eur)", "amount (usd)",
    "amount (gbp)", "net amount", "total", "importo", "kwota", "bedrag", "belopp", "beløp",
    "määrä", "montant"
  ]
  const DEBIT_HEADERS = [
    "debit", "debito", "débito", "débit", "saida", "saída", "money out", "spent",
    "charge", "withdrawal", "paid out", "lastschrift", "ausgabe", "dare", "af",
    "afschrijving", "ut", "debet"
  ]
  const CREDIT_HEADERS = [
    "credit", "credito", "crédito", "crédit", "entrada", "money in", "received",
    "income", "deposit", "paid in", "gutschrift", "einnahme", "avere", "bij",
    "bijschrijving", "inn", "kredit"
  ]
  const BALANCE_HEADERS = [
    "balance", "saldo", "running balance", "saldo contabilistico", "saldo contabilístico",
    "saldo disponivel", "saldo disponível", "saldo disponible", "saldo actual", "solde",
    "kontostand", "saldo na trn", "saldo po transakcji", "saldis"
  ]

  const STATE_HEADERS = ["state", "status", "estado"]
  const FEE_HEADERS = ["fee", "fees", "comissão", "comissao"]
  const NOT_DONE = /revert|declin|pend|fail|cancel|anulad|recusad/i

  const INDICATOR_HEADERS = [
    "af bij", "af/bij", "d/c", "debit/credit", "cr/dr", "sign", "direction", "mutatiesoort"
  ]

  let colMap: {
    date: number
    merchant: number
    amount: number
    debit: number
    credit: number
    balance: number
    indicator: number
  } = { date: -1, merchant: -1, amount: -1, debit: -1, credit: -1, balance: -1, indicator: -1 }

  for (let i = 0; i < Math.min(lines.length, 12); i++) {
    const rawCols = splitCsvLine(lines[i], delimiter)
    const cols = rawCols.map(c => c.toLowerCase().replace(/["']/g, "").trim())
    
    let foundDate = -1
    let foundMerchant = -1
    let foundAmount = -1
    let foundDebit = -1
    let foundCredit = -1
    let foundBalance = -1
    let foundIndicator = -1

    // Step 1: Strict matching for Date, Amount, Debit, Credit, Balance, Indicator
    cols.forEach((col, idx) => {
      if (foundDate === -1 && DATE_HEADERS.some(h => col === h || col.includes(h))) foundDate = idx
      if (foundAmount === -1 && AMOUNT_HEADERS.some(h => col === h || col.startsWith(h))) foundAmount = idx
      if (foundDebit === -1 && DEBIT_HEADERS.some(h => col === h || col.startsWith(h))) foundDebit = idx
      if (foundCredit === -1 && CREDIT_HEADERS.some(h => col === h || col.startsWith(h))) foundCredit = idx
      if (foundBalance === -1 && BALANCE_HEADERS.some(h => col === h || col.includes(h))) foundBalance = idx
      // Exact match only: "designação" contains "sign"
      if (foundIndicator === -1 && INDICATOR_HEADERS.includes(col)) foundIndicator = idx
    })

    // Step 2: Primary Merchant Match (Description, Payee, Libellé, Begünstigter)
    cols.forEach((col, idx) => {
      if (foundMerchant === -1 && idx !== foundDate && idx !== foundAmount && idx !== foundDebit && idx !== foundCredit && idx !== foundBalance && idx !== foundIndicator) {
        if (PRIMARY_MERCHANT_HEADERS.some(h => col === h || col.includes(h))) foundMerchant = idx
      }
    })

    // Step 3: Fallback Merchant Match (Details, Name, Reference)
    if (foundMerchant === -1) {
      cols.forEach((col, idx) => {
        if (foundMerchant === -1 && idx !== foundDate && idx !== foundAmount && idx !== foundDebit && idx !== foundCredit && idx !== foundBalance && idx !== foundIndicator) {
          if (FALLBACK_MERCHANT_HEADERS.some(h => col === h || col.includes(h))) foundMerchant = idx
        }
      })
    }

    // A valid CSV bank header must at least have a Date column and either an Amount, Debit, or Credit column
    if (foundDate !== -1 && (foundAmount !== -1 || (foundDebit !== -1 && foundCredit !== -1))) {
      headerIndex = i
      colMap = {
        date: foundDate,
        merchant: foundMerchant !== -1 ? foundMerchant : (foundDate === 0 && foundAmount !== 1 ? 1 : 0),
        amount: foundAmount,
        debit: foundDebit,
        credit: foundCredit,
        balance: foundBalance,
        indicator: foundIndicator,
      }
      break
    }
  }

  // If no recognizable CSV header was matched, abort to allow fallback to standard text parser
  if (headerIndex === -1) return null

  const headerCols = splitCsvLine(lines[headerIndex], delimiter).map(c => c.toLowerCase().replace(/["']/g, "").trim())
  const stateCol = headerCols.findIndex(c => STATE_HEADERS.includes(c))
  const feeCol = headerCols.findIndex(c => FEE_HEADERS.includes(c))

  const txList: ParsedCsvTransaction[] = []
  let latestYear = new Date().getFullYear()
  let latestMonth = new Date().getMonth() + 1
  let initialBalance = 0
  let firstBalanceCaptured = false
  // True once a row states its own direction, through a debit/credit column, an indicator or a sign
  let hasExplicitSigns = false

  // Some banks write debits as negative numbers. If a file also has positive debits, a negative one is a reversal.
  const hasPositiveDebits = colMap.debit !== -1 && lines
    .slice(headerIndex + 1)
    .some((line) => (parseFlexibleAmount(splitCsvLine(line, delimiter)[colMap.debit]) ?? 0) > 0)

  for (let i = headerIndex + 1; i < lines.length; i++) {
    const rawLine = lines[i]
    if (!rawLine) continue

    const cols = splitCsvLine(rawLine, delimiter)
    if (cols.length <= Math.max(colMap.date, colMap.amount, colMap.debit, colMap.credit)) continue

    const dateStr = cols[colMap.date]
    const parsedDate = parseFlexibleDate(dateStr)
    if (!parsedDate) continue

    latestYear = parsedDate.year
    latestMonth = parsedDate.month

    let merchant = colMap.merchant !== -1 && cols[colMap.merchant] ? cols[colMap.merchant].replace(/^["']|["']$/g, "").trim() : "Card Transaction"
    if (!merchant) merchant = "Card Transaction"

    let finalAmount: number | null = null

    // Case A: Separate Debit and Credit columns
    if (colMap.debit !== -1 && colMap.credit !== -1) {
      const debitVal = parseFlexibleAmount(cols[colMap.debit])
      const creditVal = parseFlexibleAmount(cols[colMap.credit])

      if (creditVal !== null && creditVal > 0) {
        finalAmount = Math.abs(creditVal)
      } else if (debitVal !== null && debitVal !== 0) {
        finalAmount = hasPositiveDebits ? -debitVal : -Math.abs(debitVal)
      }
      if (finalAmount !== null) hasExplicitSigns = true
    }

    // Case B: Single Amount column (standard signed or unsigned amount with optional indicator)
    if (finalAmount === null && colMap.amount !== -1) {
      const amtVal = parseFlexibleAmount(cols[colMap.amount])
      if (amtVal !== null) {
        finalAmount = amtVal
        if (amtVal < 0 || cols[colMap.amount].includes("+")) hasExplicitSigns = true

        if (colMap.indicator !== -1 && cols[colMap.indicator]) {
          const ind = cols[colMap.indicator].toLowerCase().trim()
          if (["af", "debit", "debito", "débito", "dr", "d", "out", "outflow"].some(k => ind === k || ind.startsWith(k))) {
            finalAmount = -Math.abs(finalAmount)
            hasExplicitSigns = true
          } else if (["bij", "credit", "credito", "crédito", "cr", "c", "in", "inflow"].some(k => ind === k || ind.startsWith(k))) {
            finalAmount = Math.abs(finalAmount)
            hasExplicitSigns = true
          }
        }
      }
    }

    if (finalAmount === null || isNaN(finalAmount)) continue
    // Revolut lists purchases that never went through, and its fee apart from the amount
    if (stateCol !== -1 && NOT_DONE.test(cols[stateCol] ?? "")) continue
    const fee = feeCol !== -1 ? Math.abs(parseFlexibleAmount(cols[feeCol] ?? "") ?? 0) : 0
    if (fee > 0) finalAmount = Math.round((finalAmount - fee) * 100) / 100

    // Balance extraction
    let lineBalance: number | null = null
    if (colMap.balance !== -1 && cols[colMap.balance]) {
      const balVal = parseFlexibleAmount(cols[colMap.balance])
      if (balVal !== null && !isNaN(balVal)) {
        lineBalance = balVal
        if (!firstBalanceCaptured) {
          initialBalance = balVal
          firstBalanceCaptured = true
        }
      }
    }

    const categoryId = categoryMatcher ? (categoryMatcher(merchant) ?? null) : null

    txList.push({
      id: `csv-${i}-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      date: parsedDate.date.toISOString(),
      merchant,
      amount: finalAmount,
      balance: lineBalance,
      raw_text: rawLine,
      isIncome: finalAmount > 0,
      category_id: categoryId,
      checked: true,
    })
  }

  if (txList.length === 0) return null

  const reconciled = reconcileParsedTransactions(txList, initialBalance, hasExplicitSigns)

  return {
    transactions: reconciled.transactions,
    initialBalance: reconciled.initialBalance,
    closingBalance: reconciled.closingBalance,
    startDate: `${latestYear}-${String(latestMonth).padStart(2, "0")}-01`,
    month: latestMonth,
    year: latestYear,
    parityReconciled: reconciled.parityReconciled,
  }
}

const MONTH_NAME_MAP: Record<string, number> = {
  jan: 1, fev: 2, feb: 2, mar: 3, abr: 4, apr: 4, mai: 5, may: 5, jun: 6,
  jul: 7, ago: 8, aug: 8, set: 9, sep: 9, out: 10, oct: 10, nov: 11, dez: 12, dec: 12
}

/**
 * Multi-Line Statement Block Parser
 * Specifically handles PDF text extracts where each transaction spans 2-5 consecutive lines
 * (e.g. Santander PDF, CaixaBank PDF, Millennium BCP PDF, BBVA PDF).
 */
export function parseMultiLineStatement(
  text: string,
  categoryMatcher?: (merchant: string) => number | null
): ParsedCsvResult | null {
  if (!text || !text.trim()) return null

  const rawLines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean)
  if (rawLines.length < 3) return null

  const txList: ParsedCsvTransaction[] = []
  let latestYear = new Date().getFullYear()
  let latestMonth = new Date().getMonth() + 1
  let initialBalance = 0
  let firstBalanceCaptured = false

  // Regex patterns for line-based date
  const textDateRegex = /^(\d{1,2})\s+([a-zA-Z]{3,4})\.?\s+(\d{4})$/i
  const numericDateRegex = /^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})$/

  let i = 0
  while (i < rawLines.length) {
    const line = rawLines[i]
    let parsedDate: { date: Date; year: number; month: number; day: number } | null = null

    // Check textual date e.g. "19 jun. 2026"
    const textDateMatch = line.match(textDateRegex)
    if (textDateMatch) {
      const day = parseInt(textDateMatch[1], 10)
      const monthKey = textDateMatch[2].toLowerCase().replace(/\.$/, "")
      const month = MONTH_NAME_MAP[monthKey] || (new Date().getMonth() + 1)
      const year = parseInt(textDateMatch[3], 10)
      const d = new Date(Date.UTC(year, month - 1, day))
      if (!isNaN(d.getTime())) {
        parsedDate = { date: d, year, month, day }
      }
    }

    // Check numeric date e.g. "19/06/2026"
    if (!parsedDate) {
      const numDateMatch = line.match(numericDateRegex)
      if (numDateMatch) {
        parsedDate = parseFlexibleDate(line)
      }
    }

    if (parsedDate) {
      latestYear = parsedDate.year
      latestMonth = parsedDate.month

      let j = i + 1
      // Skip secondary date lines (e.g. "D. valor: 19 jun. 2026")
      if (j < rawLines.length && /^(?:d\.\s*valor|data\s*valor|valuta|value\s*date):/i.test(rawLines[j])) {
        j++
      }

      let merchant = ""
      if (j < rawLines.length && !/^[+-]?[\d\s.,]+[€$£]?$/.test(rawLines[j])) {
        merchant = rawLines[j]
        j++
      }

      let finalAmount: number | null = null
      if (j < rawLines.length && /^[+-]?[\d\s.,]+[€$£]?$/.test(rawLines[j])) {
        finalAmount = parseFlexibleAmount(rawLines[j])
        j++
      }

      let lineBalance: number | null = null
      if (j < rawLines.length && /^[+-]?[\d\s.,]+[€$£]?$/.test(rawLines[j])) {
        const bal = parseFlexibleAmount(rawLines[j])
        if (bal !== null && !isNaN(bal)) {
          lineBalance = bal
          if (!firstBalanceCaptured) {
            initialBalance = bal
            firstBalanceCaptured = true
          }
        }
        j++
      }

      if (merchant && finalAmount !== null && !isNaN(finalAmount)) {
        const categoryId = categoryMatcher ? (categoryMatcher(merchant) ?? null) : null
        txList.push({
          id: `pdf-${i}-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          date: parsedDate.date.toISOString(),
          merchant: merchant.trim(),
          amount: finalAmount,
          balance: lineBalance,
          raw_text: `${line} | ${merchant} | ${finalAmount}`,
          isIncome: finalAmount > 0,
          category_id: categoryId,
          checked: true,
        })
        i = j
        continue
      }
    }

    i++
  }

  if (txList.length === 0) return null

  // Reconcile signs using running balance deltas and global checksum parity
  const reconciled = reconcileParsedTransactions(txList, initialBalance)

  return {
    transactions: reconciled.transactions,
    initialBalance: reconciled.initialBalance,
    closingBalance: reconciled.closingBalance,
    startDate: `${latestYear}-${String(latestMonth).padStart(2, "0")}-01`,
    month: latestMonth,
    year: latestYear,
    parityReconciled: reconciled.parityReconciled,
  }
}

/**
 * Disambiguate transaction sign based on high-confidence multi-lingual keywords & action indicators
 */
export function disambiguateSignBySemantics(
  text: string,
  rawAmount: number,
  /** With nothing to go on: statements list spending unsigned; an AI reading already carries a sign. */
  whenUnsure: "expense" | "keep" = "expense",
): number {
  const lower = text.toLowerCase()

  // Explicit positive sign attached to a currency/number (e.g., "+20€", "+€20", "+ 20.00")
  if (/(?:^|[\s(])\+\s*[€$£]?\s*\d/.test(text)) {
    return Math.abs(rawAmount)
  }

  // High-confidence outflow action prefixes
  const isOutflowAction = [
    'compra', 'pagamento', 'levantamento', 'retirada', 'retirado', 'saída', 'saida', 'débito', 'debito', 
    'purchase', 'payment', 'withdrawal', 'charge', 'spent', 'gastei', 'paguei', 'cargo', 'salida', 'gasto', 'pago', 
    'sortie', 'achat', 'ausgabe', 'kauf', 'zahlung', 'spesa', 'addebito', 'af', 'debet',
    'trf.imed. p/', 'transferência p/', 'transferencia p/', 'comissão', 'tarifa', 'imposto', 'fee', 'atm'
  ].some(kw => lower.includes(kw))

  // High-confidence inflow action prefixes
  const isInflowAction = [
    'ordenado', 'salário', 'salario', 'vencimento', 'recebido', 'recebi', 'devolveu', 'pagou-me', 'pagou me',
    'transferiu-me', 'transferiu me', 'mandou-me', 'mandou me', 'enviou-me', 'enviou me', 'reembolso', 'devolução', 'devolucao',
    'salary', 'payroll', 'paycheck', 'deposit', 'received', 'got paid', 'paid me', 'sent me', 'refund', 'reimbursement',
    'ingreso', 'nómina', 'nomina', 'sueldo', 'recibido', 'revenu', 'salaire', 'gehalt', 'lohn', 'erstattung', 'stipendio', 'rimborso', 'bij',
    'trf.imed. de', 'transferência de', 'transferencia de', 'cashback', 'rewards', 'abono', 'bónus', 'bonus', 'prémio', 'premio'
  ].some(kw => lower.includes(kw))

  if (isOutflowAction && !isInflowAction) {
    return -Math.abs(rawAmount)
  }
  if (isInflowAction && !isOutflowAction) {
    return Math.abs(rawAmount)
  }

  const isOutflow = MULTI_LANG_OUTFLOW_KW.some(kw => lower.includes(kw))
  const isInflow = MULTI_LANG_INFLOW_KW.some(kw => lower.includes(kw))

  if (isOutflow && !isInflow) {
    return -Math.abs(rawAmount)
  }
  if (isInflow && !isOutflow) {
    return Math.abs(rawAmount)
  }

  return whenUnsure === "keep" ? rawAmount : -Math.abs(rawAmount)
}

/**
 * Reconcile Running Balance Deltas & Global Statement Checksum
 * Deterministic mathematical algorithm that verifies sign (+/-) and solves inverted transactions.
 */
export function reconcileParsedTransactions(
  transactions: ParsedCsvTransaction[],
  providedInitialBalance: number = 0,
  hasExplicitSigns: boolean = transactions.some((t) => t.amount < 0)
): {
  transactions: ParsedCsvTransaction[]
  initialBalance: number
  closingBalance?: number | null
  parityReconciled: boolean
} {
  if (transactions.length === 0) {
    return { transactions, initialBalance: providedInitialBalance, parityReconciled: false }
  }

  const txs = transactions.map(t => ({ ...t }))

  // Step 1: Detect chronology (Ascending oldest-first vs Descending newest-first)
  let isDescending = false
  const validDates = txs.map(t => new Date(t.date).getTime()).filter(t => !isNaN(t))
  if (validDates.length >= 2) {
    const firstDate = validDates[0]
    const lastDate = validDates[validDates.length - 1]
    if (firstDate > lastDate) {
      isDescending = true // e.g. Row 0 is 30th June, Row N-1 is 1st June
    }
  }

  // Step 2: Running Balance Delta Sign Inference
  // If row has balance B_i and adjacent chronological row has B_prev: Delta = B_i - B_prev
  let runningDeltasApplied = 0

  for (let i = 0; i < txs.length; i++) {
    // A sign the bank wrote is never overruled by arithmetic on the balance column
    if (hasExplicitSigns) break

    const currentBal = txs[i].balance
    if (currentBal === null || currentBal === undefined || isNaN(currentBal)) {
      // No sign and no balance: the words are all there is
      txs[i].amount = disambiguateSignBySemantics(`${txs[i].merchant} ${txs[i].raw_text}`, txs[i].amount)
      txs[i].isIncome = txs[i].amount > 0
      continue
    }

    let prevBal: number | null = null
    if (isDescending) {
      // In descending order, the preceding chronological row is at index i+1
      if (i + 1 < txs.length && txs[i + 1].balance !== null && txs[i + 1].balance !== undefined) {
        prevBal = txs[i + 1].balance!
      }
    } else {
      // In ascending order, the preceding chronological row is at index i-1
      if (i > 0 && txs[i - 1].balance !== null && txs[i - 1].balance !== undefined) {
        prevBal = txs[i - 1].balance!
      }
    }

    if (prevBal !== null && !isNaN(prevBal)) {
      const delta = Math.round((currentBal - prevBal) * 100) / 100
      if (Math.abs(delta) > 0.005) {
        const rawAbs = Math.abs(txs[i].amount)
        if (delta < 0) {
          // Balance decreased -> Outflow / Expense
          txs[i].amount = -rawAbs
          txs[i].isIncome = false
          runningDeltasApplied++
        } else if (delta > 0) {
          // Balance increased -> Inflow / Income
          txs[i].amount = rawAbs
          txs[i].isIncome = true
          runningDeltasApplied++
        }
      }
    } else if (!hasExplicitSigns) {
      // No adjacent balance pair and the statement does not sign its amounts: use semantic disambiguation
      const signedAmt = disambiguateSignBySemantics(`${txs[i].merchant} ${txs[i].raw_text}`, txs[i].amount)
      txs[i].amount = signedAmt
      txs[i].isIncome = signedAmt > 0
    }
  }

  // Step 3: Determine Opening Balance & Closing Balance from sequence
  let resolvedInitialBalance = providedInitialBalance
  let resolvedClosingBalance: number | null = null

  if (isDescending) {
    // Row 0 is latest (closing balance), Row N-1 is earliest (opening balance before transactions)
    const oldestRow = txs[txs.length - 1]
    const newestRow = txs[0]
    if (oldestRow.balance !== null && oldestRow.balance !== undefined) {
      resolvedInitialBalance = oldestRow.balance - oldestRow.amount
    }
    if (newestRow.balance !== null && newestRow.balance !== undefined) {
      resolvedClosingBalance = newestRow.balance
    }
  } else {
    // Row 0 is earliest, Row N-1 is latest
    const oldestRow = txs[0]
    const newestRow = txs[txs.length - 1]
    if (oldestRow.balance !== null && oldestRow.balance !== undefined) {
      resolvedInitialBalance = oldestRow.balance - oldestRow.amount
    }
    if (newestRow.balance !== null && newestRow.balance !== undefined) {
      resolvedClosingBalance = newestRow.balance
    }
  }

  if (resolvedInitialBalance === 0 && providedInitialBalance > 0) {
    resolvedInitialBalance = providedInitialBalance
  }

  // Step 4: Boundary Row Reconciliation against Initial Balance
  if (resolvedInitialBalance !== 0 && !hasExplicitSigns) {
    const boundaryIdx = isDescending ? txs.length - 1 : 0
    const bRow = txs[boundaryIdx]
    if (bRow.balance !== null && bRow.balance !== undefined) {
      const boundaryDelta = Math.round((bRow.balance - resolvedInitialBalance) * 100) / 100
      if (Math.abs(boundaryDelta) > 0.005) {
        const rawAbs = Math.abs(bRow.amount)
        if (boundaryDelta < 0) {
          bRow.amount = -rawAbs
          bRow.isIncome = false
        } else if (boundaryDelta > 0) {
          bRow.amount = rawAbs
          bRow.isIncome = true
        }
      }
    }
  }

  // Step 5: Global Statement Checksum & Multi-Item Parity Solver
  let parityReconciled = false
  if (resolvedClosingBalance !== null && resolvedInitialBalance !== null) {
    const expectedDelta = Math.round((resolvedClosingBalance - resolvedInitialBalance) * 100) / 100
    let calculatedNetFlow = Math.round(txs.reduce((acc, t) => acc + t.amount, 0) * 100) / 100
    let discrepancy = Math.round((calculatedNetFlow - expectedDelta) * 100) / 100

    if (Math.abs(discrepancy) < 0.02) {
      parityReconciled = true
    } else if (!hasExplicitSigns) {
      // Pass A: Single flipped item solver: 2 * |T_k| == |discrepancy|
      for (let k = 0; k < txs.length; k++) {
        const doubleAmt = Math.round(2 * Math.abs(txs[k].amount) * 100) / 100
        if (Math.abs(doubleAmt - Math.abs(discrepancy)) < 0.05) {
          if (discrepancy > 0 && txs[k].amount > 0) {
            txs[k].amount = -Math.abs(txs[k].amount)
            txs[k].isIncome = false
            parityReconciled = true
            break
          } else if (discrepancy < 0 && txs[k].amount < 0) {
            txs[k].amount = Math.abs(txs[k].amount)
            txs[k].isIncome = true
            parityReconciled = true
            break
          }
        }
      }

      // Pass B: Pair flipped items solver: 2 * (|T_j| + |T_k|) == |discrepancy|
      if (!parityReconciled) {
        calculatedNetFlow = Math.round(txs.reduce((acc, t) => acc + t.amount, 0) * 100) / 100
        discrepancy = Math.round((calculatedNetFlow - expectedDelta) * 100) / 100

        for (let j = 0; j < txs.length - 1 && !parityReconciled; j++) {
          for (let k = j + 1; k < txs.length && !parityReconciled; k++) {
            const pairDouble = Math.round(2 * (Math.abs(txs[j].amount) + Math.abs(txs[k].amount)) * 100) / 100
            if (Math.abs(pairDouble - Math.abs(discrepancy)) < 0.05) {
              if (discrepancy > 0 && txs[j].amount > 0 && txs[k].amount > 0) {
                txs[j].amount = -Math.abs(txs[j].amount)
                txs[j].isIncome = false
                txs[k].amount = -Math.abs(txs[k].amount)
                txs[k].isIncome = false
                parityReconciled = true
              } else if (discrepancy < 0 && txs[j].amount < 0 && txs[k].amount < 0) {
                txs[j].amount = Math.abs(txs[j].amount)
                txs[j].isIncome = true
                txs[k].amount = Math.abs(txs[k].amount)
                txs[k].isIncome = true
                parityReconciled = true
              }
            }
          }
        }
      }
    }
  }

  return {
    transactions: txs,
    initialBalance: resolvedInitialBalance,
    closingBalance: resolvedClosingBalance,
    parityReconciled
  }
}


