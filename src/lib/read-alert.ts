/** What a bank alert says, read without AI: how much, which way, and who. Null when it is not clearly a movement. */
export interface AlertReading {
  amount: number
  flow: "inflow" | "outflow"
  merchant: string | null
}

const NUMBER = String.raw`\d{1,3}(?:[ .,]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?`
const SYMBOL = String.raw`€|\$|£|R\$|EUR|USD|GBP|BRL|CHF`
// A number only counts as money with its currency beside it: alerts also carry card numbers, times and codes
const MONEY = new RegExp(String.raw`(?:(?:${SYMBOL})\s?-?\s?(${NUMBER})|(${NUMBER})\s?(?:${SYMBOL})(?![a-z]))`, "gi")

const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
const OUT = /\b(?:debito|saida|compra|compraste|comprou|pagamento|pagaste|pagou|gastaste|gastou|enviaste|enviou|levantamento|levantou|transferiste|transferiu|spent|paid|purchase|payment|sent|withdrew|withdrawal|debited|charged|cargo|pagado|gastado|paiement|achat|bezahlt|kartenzahlung)\b/
const IN = /\b(?:credito\(entrada\)|recebeu|recebeste|recebida|recebido|reembolso|devolucao|deposito|ordenado|vencimento|enviou-te|enviou-lhe|received|refund|refunded|credited|sent you|recibido|recu|erhalten)\b|credito\(entrada\)/
const BALANCE_BEFORE = /(?:saldo|balance|disponivel|available|limite|limit)[^.;\d]{0,25}$/
const OFFER = /\b(?:peca ja|ate|up to|ganhe|ganha|win|oferta|campanha|apply|simule)\b/

const NOT_PAID = /recusad|rejeitad|negad|declin|nao autoriz|insuficiente|insufficient|falhou|failed|cancelad|cancelled|anulad|\bpediu|\bpedido de|request|agendad|scheduled|\b(?:autorize|autoriza|aprove|aprova|confirme|confirma|approve|confirm)\b/

/** Refused, asked for, or still to happen: no money moved. */
export const notPaid = (text: string) => NOT_PAID.test(plain(text))

const BANKS = /^(?:santander|revolut|n26|wise|mb ?way|millennium|bcp|activobank|activo bank|caixadirecta|cgd|caixa|bpi|novo ?banco|montepio|moey|bankinter|banco|banc|credito agricola|ca mobile|abanca|unibanco|wizink|universo|bbva|monzo|starling|paypal|curve|trade republic)/
const GENERIC = /^(?:compra|pagamento|transferencia|movimento|debito|credito|alerta|notifica|cartao|card|payment|purchase|transaction|alert|mbway|conta|nova|new)/

function toNumber(text: string): number {
  const clean = text.replace(/\s/g, "")
  const decimals = clean.match(/[.,](\d{1,2})$/)
  const whole = (decimals ? clean.slice(0, -decimals[0].length) : clean).replace(/[.,]/g, "")
  return Number(decimals ? `${whole}.${decimals[1]}` : whole)
}

/** "em CONTINENTE FARO com o cartão": the name runs until the alert moves on to something else. */
function findName(text: string, flow: AlertReading["flow"]): string | null {
  const lead = flow === "inflow" ? "de|do|da|from|by" : "em|no comerciante|junto de|para|at|to"
  const stop = String.raw`\s+(?:com|no valor|no cart[aã]o|na conta|de\s+\d|às|as\s+\d|em\s+\d|a\s+\d|with|using|on|via|ending|cart[aã]o)\b|[.;,(]|\s-\s|$`
  const name = new RegExp(String.raw`\s(?:${lead})\s+(?!(?:${SYMBOL}|${NUMBER}|o|a|os|as|valor|cart[aã]o|conta|your|seu|sua)(?:\s|$))(.+?)(?=${stop})`, "gi")
  for (const match of text.matchAll(name)) {
    const found = match[1].trim()
    if (found.length >= 2 && found.length <= 60 && !/^\d+$/.test(found)) return found
  }
  return null
}

export function readAlert(title: string, text: string): AlertReading | null {
  const body = text || title
  const words = plain(`${title} ${text}`)
  if (NOT_PAID.test(words)) return null
  const out = OUT.test(words)
  const into = IN.test(words)
  if (!out && !into) return null
  // "enviou-te" holds "enviou", and "payment received" holds "payment": being paid wins
  const flow = into ? "inflow" : "outflow"

  for (const match of body.matchAll(MONEY)) {
    const before = plain(body.slice(0, match.index))
    if (BALANCE_BEFORE.test(before) || OFFER.test(before.slice(-20))) continue
    const amount = toNumber(match[1] ?? match[2])
    if (!(amount > 0 && amount <= 1_000_000)) continue
    const named = findName(` ${body}`, flow)
    // Revolut puts the shop in the title
    const head = plain(title)
    const merchant = named ?? (title && text && !BANKS.test(head) && !GENERIC.test(head) ? title.trim() : null)
    return { amount, flow, merchant }
  }
  return null
}
