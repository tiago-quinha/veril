import { disambiguateSignBySemantics, type ParsedCsvResult, type ParsedCsvTransaction } from "./csv-bank-parser"

/**
 * Statements with one movement per line: date(s), description, amount, balance.
 * Covers the layouts of novobanco, ActivoBank, Millennium bcp, Santander, BPI, Montepio, CGD and Crédito Agrícola,
 * which differ in date order, thousands separator, and where the sign is written.
 */

const DATE = String.raw`(?:\d{4}[-\/.]\d{2}[-\/.]\d{2}|\d{1,2}[-\/.]\d{2}(?:[-\/.]\d{4}|[-\/.]\d{2})?)`
const MONEY = String.raw`[+-]?\d{1,3}(?:[ .,]\d{3})*[.,]\d{2}[+-]?|[+-]?\d+[.,]\d{2}[+-]?`
const ROW = new RegExp(String.raw`^(${DATE})(?:\s+(${DATE}))?\s+(\D.*)$`)
// Amount, optional D/C mark, optional balance, at the end of the row
const TAIL = new RegExp(String.raw`^(.*?\S)\s+(${MONEY})(?:\s*(?:EUR|€))?(?:\s+([DC]))?(?:\s+(${MONEY})(?:\s*(?:EUR|€))?)?(?:\s+EUR)?$`)
const OPENING = /^(?:\S+\s+)?saldo\s+(?:inicial|anterior)/i
const CLOSING = /^(?:\S+\s+)?saldo\s+(?:final|contabil|act?ual\s+contabil)/i
const NOT_A_MOVEMENT = /^(?:saldo|total|a transportar|transporte)\b/i

function money(text: string): number {
  const negative = text.includes("-")
  const digits = text.replace(/[^\d.,]/g, "")
  const cents = digits.slice(-2)
  const value = Number(`${digits.slice(0, -3).replace(/[.,]/g, "")}.${cents}`)
  return negative ? -value : value
}
const signed = (text: string) => /[+-]/.test(text)
const near = (a: number, b: number) => Math.abs(a - b) < 0.006

type Period = { start: Date; end: Date }

function fullDate(text: string): Date | null {
  const parts = text.split(/[-\/.]/).map(Number)
  if (parts.length !== 3) return null
  const [y, m, d] = parts[0] > 31 ? parts : [parts[2] < 100 ? 2000 + parts[2] : parts[2], parts[1], parts[0]]
  const date = new Date(Date.UTC(y, m - 1, d))
  return date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? date : null
}

function findPeriod(text: string, now: Date): Period {
  const full = String.raw`(\d{4}[-\/.]\d{2}[-\/.]\d{2}|\d{2}[-\/.]\d{2}[-\/.]\d{4})`
  const match = text.match(new RegExp(String.raw`${full}\s+(?:a|até|to)\s*:?\s*${full}`, "i"))
  const start = match && fullDate(match[1])
  const end = match && fullDate(match[2])
  if (start && end) return { start, end }
  const any = text.match(new RegExp(full))
  const one = (any && fullDate(any[1])) || now
  return { start: one, end: one }
}

/** A date without its year belongs to the year that puts it closest to the statement's period. */
function partialDate(text: string, monthFirst: boolean, period: Period): Date | null {
  const [a, b] = text.split(/[-\/.]/).map(Number)
  const [month, day] = monthFirst ? [a, b] : [b, a]
  const middle = (period.start.getTime() + period.end.getTime()) / 2
  const options = [-1, 0, 1].map((shift) => new Date(Date.UTC(period.end.getUTCFullYear() + shift, month - 1, day)))
  const best = options.sort((x, y) => Math.abs(x.getTime() - middle) - Math.abs(y.getTime() - middle))[0]
  return best.getUTCMonth() === month - 1 && best.getUTCDate() === day ? best : null
}

interface Row { date: Date; description: string; amount: string; mark?: string; balance?: number; raw: string }

/** "PAG 123 456.00 1 000.00": spaces part both words and thousands, so the running balance decides where the amount starts. */
function readTail(text: string, previous: number | null): Omit<Row, "date" | "raw"> | null {
  const columns = text.split(/\s{2,}|\t/)
  const match = text.match(TAIL)
  if (!match) return null
  let [, description, amount] = match
  const balance = match[4] === undefined ? undefined : money(match[4])
  // Columns were kept apart: the amount is exactly its own cell
  const cell = columns.find((c, i) => i > 0 && new RegExp(`^(?:${MONEY})(?:\\s*(?:EUR|€))?$`).test(c))
  if (cell) {
    amount = cell.replace(/\s*(?:EUR|€)$/, "")
    description = text.slice(0, text.indexOf(cell)).trim()
  } else if (previous !== null && balance !== undefined && !near(Math.abs(balance - previous), Math.abs(money(amount)))) {
    for (let cut = amount; cut.includes(" ");) {
      const head = cut.slice(0, cut.indexOf(" "))
      cut = cut.slice(head.length + 1)
      if (near(Math.abs(balance - previous), Math.abs(money(cut)))) {
        description = `${description} ${amount.slice(0, amount.length - cut.length).trim()}`
        amount = cut
        break
      }
    }
  }
  return { description: description.replace(/\s+/g, " ").trim(), amount, mark: match[3], balance }
}

export function parseStatementLines(
  text: string,
  categoryMatcher?: (merchant: string) => number | null,
  now: Date = new Date(),
): ParsedCsvResult | null {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  const period = findPeriod(text, now)

  // ActivoBank and Millennium write month.day; everyone else writes the day first
  const partials = lines.map((l) => l.match(/^(\d{1,2})\.(\d{2})(?![.\d])/)).filter((m) => m !== null)
  const monthFirst = partials.length > 0 && partials.every((m) => Number(m[1]) <= 12)
    && (/ACTVPTPL|BCOMPTPL/.test(text) || partials.some((m) => Number(m[2]) > 12))

  const rows: Row[] = []
  let opening: number | null = null
  let closed = false

  for (const line of lines) {
    if (OPENING.test(line)) {
      // A second opening balance is another account (savings, deposits): its movements are not this one's
      if (closed && rows.length > 0) break
      const amounts = line.match(new RegExp(MONEY, "g"))
      if (opening === null && amounts) opening = money(amounts[amounts.length - 1])
      continue
    }
    if (CLOSING.test(line)) { closed = true; continue }

    const match = line.match(ROW)
    if (!match || NOT_A_MOVEMENT.test(match[3])) continue
    const tail = readTail(match[3], rows[rows.length - 1]?.balance ?? opening)
    if (!tail || NOT_A_MOVEMENT.test(tail.description)) continue
    const date = match[1].split(/[-\/.]/).length === 3 ? fullDate(match[1]) : partialDate(match[1], monthFirst && match[1].includes("."), period)
    if (date) rows.push({ date, raw: line, ...tail })
  }
  if (rows.length === 0) return null

  const newestFirst = rows[0].date > rows[rows.length - 1].date
  // In a file where spending carries a minus, a bare amount is money in
  const minusMeansOut = rows.some((r) => r.amount.includes("-"))

  const transactions: ParsedCsvTransaction[] = rows.map((row, i) => {
    const size = Math.abs(money(row.amount))
    const before = (newestFirst ? rows[i + 1]?.balance : rows[i - 1]?.balance ?? opening) ?? null
    const change = before !== null && row.balance !== undefined ? row.balance - before : null
    const amount =
      row.mark ? (row.mark === "D" ? -size : size)
      : signed(row.amount) ? money(row.amount)
      : change !== null && near(Math.abs(change), size) ? (change < 0 ? -size : size)
      : minusMeansOut ? size
      : disambiguateSignBySemantics(row.description, size)
    return {
      id: `line-${i}-${row.date.getTime()}`,
      date: row.date.toISOString(),
      merchant: row.description,
      amount,
      balance: row.balance ?? null,
      raw_text: row.raw,
      isIncome: amount > 0,
      category_id: categoryMatcher?.(row.description) ?? null,
      checked: true,
    }
  })

  const first = newestFirst ? transactions[transactions.length - 1] : transactions[0]
  const last = newestFirst ? transactions[0] : transactions[transactions.length - 1]
  const firstDate = new Date(first.date)
  const month = firstDate.getUTCMonth() + 1
  return {
    transactions,
    initialBalance: opening ?? (first.balance != null ? Math.round((first.balance - first.amount) * 100) / 100 : 0),
    closingBalance: last.balance,
    startDate: `${firstDate.getUTCFullYear()}-${String(month).padStart(2, "0")}-01`,
    month,
    year: firstDate.getUTCFullYear(),
  }
}
