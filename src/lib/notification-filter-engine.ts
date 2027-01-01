/**
 * Dynamic Multi-Layer Financial Notification Filter Engine
 * 
 * Implements a 5-layer extensible architecture for real-time bank push notifications:
 * - Layer 1: Structural & Syntactic Financial Token Detection (Currency & Numbers)
 * - Layer 2: Multi-Lingual Semantic Intent Classifiers (PT, EN, ES, FR, DE, IT, NL, PL)
 * - Layer 3: Dynamic Global Banking & FinTech App Registry
 * - Layer 4: Real-Time AI Semantic Disambiguation Bridge
 * - Layer 5: User Custom Profile Overrides & Rule Dispatches
 */

import { generateAIContent } from "./ai-bridge"
import { NATIVE_APP_ID } from "@/lib/native-app"
import { notPaid, readAlert } from "@/lib/read-alert"

export interface NotificationPayload {
  appName?: string
  packageName?: string
  title?: string
  text?: string
  raw_text?: string
  timestamp?: number
}

export interface FilterResult {
  isAccepted: boolean
  layerMatched: 1 | 2 | 3 | 4 | 5
  rejectionReason?: string
  extractedAmount?: number | null
  extractedMerchant?: string | null
  flowDirection?: "inflow" | "outflow"
  detectedLanguage?: string
  confidence: number
}

// ---------------------------------------------------------------------------
// LAYER 1: STRUCTURAL & FINANCIAL PATTERN DEFINITIONS
// ---------------------------------------------------------------------------

// Universal Currency Symbols & ISO Codes
export const FINANCIAL_CURRENCIES = [
  "€", "$", "£", "¥", "₣", "₹", "₩", "₺", "₴", "₸", "₫", "₭", "฿", "₱", "₲", "R$", "CHF", "kr", "zł", "Kč", "Ft", "lei", "kn"
]

export const FINANCIAL_CURRENCY_CODES = [
  "EUR", "USD", "GBP", "BRL", "CAD", "AUD", "CHF", "PLN", "CZK", "SEK", "NOK", "DKK", 
  "JPY", "INR", "MXN", "ARS", "CLP", "COP", "PEN", "TRY", "AED", "SAR", "QAR", "SGD", "HKD", "NZD", "ZAR"
]

// Regex for extracting currency amounts: e.g. "14.50 €", "€ 14,50", "$1,250.00", "R$ 45,90", "120.00 CHF", "-15.00"
export const FINANCIAL_AMOUNT_REGEX = /(?:[€$£¥₹₩₺₴₸₫₭฿₱₲RCHFkrzłKčFtlei\s]|(?:EUR|USD|GBP|BRL|CAD|AUD|CHF|PLN|CZK|SEK|NOK|DKK)\s*)?([+-]?\s*\d{1,3}(?:[.,\s]\d{3})*(?:[.,]\d{1,2})|\d+(?:[.,]\d{1,2})?)\s*(?:[€$£¥₹₩₺₸₫₭฿₱₲]|EUR|USD|GBP|BRL|CAD|AUD|CHF|PLN|CZK|SEK|NOK|DKK)?/i

// Strict Standalone OTP / 2FA Verification pattern without financial transaction context
export const STRICT_OTP_REGEX = /\b(?:\d{4,8}|[A-Z0-9]{6,8})\b/

// ---------------------------------------------------------------------------
// LAYER 2: MULTI-LINGUAL SEMANTIC INTENT TAXONOMY
// Supports Portuguese, English, Spanish, French, German, Italian, Dutch, Polish
// ---------------------------------------------------------------------------

export interface SemanticRuleCategory {
  category: string
  patterns: Record<string, string[]> // languageCode -> keywords
}

export const MARKETING_AND_NON_TX_TAXONOMY: SemanticRuleCategory[] = [
  {
    category: "LOANS_AND_CREDIT_PROMOTIONS",
    patterns: {
      pt: [
        "crédito pessoal", "credito pessoal", "crédito habitação", "credito habitacao", "crédito pré-aprovado",
        "credito pre-aprovado", "pré-aprovado", "pre-aprovado", "peça já", "peca ja", "peça o seu", "peca o seu",
        "ganhe até", "ganhe ate", "convide um amigo", "convide", "oferta especial", "oferta exclusiva", "campanha",
        "desconto", "adesão", "taxa de juro", "tanf", "taeg", "tan", "simule já", "simulação", "aproveite já",
        "limite disponível", "aumente o seu limite", "solicite", "linha de crédito"
      ],
      en: [
        "pre-approved", "preapproved", "apply now", "apply today", "invite a friend", "refer a friend", "earn up to",
        "loan offer", "personal loan", "credit line", "special offer", "promotional offer", "exclusive offer",
        "exclusive deal", "cashback offer", "boost your limit", "apr", "interest rate", "borrow up to", "qualify for"
      ],
      es: [
        "préstamo", "prestamo", "préstamo preconcedido", "prestamo preconcedido", "solicita ya", "gana hasta",
        "invita a un amigo", "promoción", "promocion", "tipo de interés", "tae", "tin", "simula tu cuota",
        "crédito disponible", "aumenta tu límite", "oferta exclusiva"
      ],
      fr: [
        "prêt personnel", "pret personnel", "crédit pré-accordé", "credit pre-accorde", "offre spéciale",
        "profitez de", "parrainez un ami", "gagnez jusqu'à", "taux d'intérêt", "taeg", "empruntez jusqu'à", "simulez votre crédit"
      ],
      de: [
        "kreditangebot", "persönlicher kredit", "vorab genehmigt", "jetzt beantragen", "freunde werben",
        "sonderangebot", "zinssatz", "effektiver jahreszins", "kreditrahmen erhöhen"
      ],
      it: [
        "prestito personale", "preapprovato", "richiedi ora", "invita un amico", "offerta speciale", "tasso di interesse", "tan", "taeg"
      ],
      nl: [
        "persoonlijke lening", "vooraf goedgekeurd", "vraag nu aan", "speciale aanbieding", "rentevoet", "leen tot"
      ],
      pl: [
        "pożyczka gotówkowa", "kredyt gotówkowy", "wstępnie zaakceptowany", "złóż wniosek", "zaproś znajomego", "oferta specjalna", "rrso"
      ]
    }
  },
  {
    category: "LOYALTY_POINTS_AND_REWARDS",
    patterns: {
      pt: [
        "pontos", "meus pontos", "pontos acumulados", "troque os seus pontos", "troque seus pontos", "pontos e vantagens",
        "pontos esfera", "esfera", "recompensas", "recompensa", "clube santander", "santander plus", "santander benefits",
        "vantagens", "programa de fidelidade", "programa de pontos", "pontos cartão", "saldo de pontos",
        "pontos disponíveis", "ganhe pontos", "acumule pontos", "cupão", "cupao", "cupom", "voucher", "vale de compras",
        "vale presente", "gift card", "parceiros", "desconto em combustíveis", "campanha em vigor", "cashback disponível",
        "ativação de cupão", "ativar cupão", "ativar cupom"
      ],
      en: [
        "reward points", "loyalty points", "bonus points", "redeem points", "points balance", "scratch card",
        "spin the wheel", "win prizes", "exclusive discount", "partner discount", "loyalty rewards", "earn points",
        "points accumulated", "membership rewards", "claim your voucher", "gift card"
      ],
      es: [
        "puntos", "puntos acumulados", "canjea tus puntos", "programa de puntos", "puntos disponibles", "premios",
        "club de recompensas", "cupón", "cupon", "vale de compra", "descuento exclusivo"
      ],
      fr: [
        "points de fidélité", "mes points", "points fidélité", "programme fidélité", "échangez vos points", "chèque cadeau", "bon d'achat"
      ],
      de: [
        "treuepunkte", "punkte einlösen", "punkteguthaben", "punkte sammeln", "prämienpunkte", "gutschein", "rabattaktion"
      ],
      it: [
        "punti fedeltà", "punti accumulati", "riscatta punti", "saldo punti", "buono acquisto", "sconto esclusivo"
      ],
      nl: [
        "spaar得punten", "punten inwisselen", "puntensaldo", "cadeaubon", "kortingscode"
      ],
      pl: [
        "punkty lojalnościowe", "wymień punkty", "saldo punktów", "zbieraj punkty", "bon podarunkowy", "kupon rabatowy"
      ]
    }
  },
  {
    category: "GAMIFICATION_AND_SWEEPSTAKES",
    patterns: {
      pt: ["raspadinha", "roda da sorte", "sorteio", "ganhe prémios", "ganhe premios", "concorra a", "jogo da sorte"],
      en: ["scratch & win", "spin the wheel", "lucky draw", "sweepstake", "raffle", "win a prize", "play and win"],
      es: ["rasca y gana", "ruleta de la suerte", "sorteo", "gana premios", "participa y gana"],
      fr: ["carte à gratter", "roue de la fortune", "tirage au sort", "gagnez des cadeaux"],
      de: ["rubbellos", "glücksrad", "gewinnspiel", "verlosung", "gewinnen sie"],
      it: ["gratta e vinci", "ruota della fortuna", "estrazione a premi", "vinci premi"],
      nl: ["kraskaart", "rad van fortuin", "winactie", "verloting"],
      pl: ["zdrapka", "koło fortuny", "loteria", "wygraj nagrody"]
    }
  },
  {
    category: "SECURITY_AND_AUTHENTICATION_CODES",
    patterns: {
      pt: [
        "código de validação", "codigo de validacao", "código de segurança", "codigo de seguranca",
        "código de autorização", "codigo de autorizacao", "código sms", "codigo sms", "código mbway para levantamento",
        "código de verificação", "código de acesso", "senha temporária", "código 2fa"
      ],
      en: [
        "verification code", "security code", "auth code", "one-time password", "otp", "2fa code",
        "authorization code", "access code", "passcode for login", "confirmation code"
      ],
      es: [
        "código de verificación", "codigo de verificacion", "código de seguridad", "código de autorización",
        "clave de acceso", "código sms"
      ],
      fr: [
        "code de sécurité", "code de securite", "code de validation", "code de vérification", "mot de passe temporaire"
      ],
      de: [
        "sicherheitscode", "bestätigungscode", "tan-code", "authentifizierungscode", "einmalkennwort"
      ],
      it: [
        "codice di sicurezza", "codice di verifica", "codice otp", "password temporanea"
      ],
      nl: [
        "beveiligingscode", "verificatiecode", "eenmalig wachtwoord", "inlogcode"
      ],
      pl: [
        "kod weryfikacyjny", "kod bezpieczeństwa", "kod autoryzacyjny", "kod sms", "hasło jednorazowe"
      ]
    }
  },
  {
    category: "APP_FEEDBACK_SURVEYS_AND_NOTICES",
    patterns: {
      pt: [
        "avaliação do serviço", "avaliacao do servico", "avalie a app", "avalie a nossa", "pesquisa de satisfação",
        "pesquisa de satisfacao", "como avalia", "novidade no app", "atualize a app", "atualize o seu app",
        "atualize os seus dados", "atualização de dados", "aviso de privacidade", "termos e condições",
        "newsletter", "comunicação comercial", "publicidade", "aviso importante"
      ],
      en: [
        "rate our app", "rate your experience", "satisfaction survey", "how would you rate", "app update available",
        "update your details", "privacy policy update", "terms and conditions update", "newsletter", "important announcement"
      ],
      es: [
        "valora la app", "evalúa nuestro servicio", "encuesta de satisfacción", "actualiza la app", "actualiza tus datos",
        "aviso de privacidad", "términos y condiciones"
      ],
      fr: [
        "notez notre application", "enquête de satisfaction", "mise à jour disponible", "mettez à jour vos données", "conditions générales"
      ],
      de: [
        "bewerten sie unsere app", "kundenzufriedenheit", "app-aktualisierung", "daten aktualisieren", "datenschutzhinweis", "agb-änderung"
      ],
      it: [
        "valuta l'app", "sondaggio di soddisfazione", "aggiorna l'app", "aggiorna i tuoi dati", "termini e condizioni"
      ],
      nl: [
        "beoordeel onze app", "tevredenheidsonderzoek", "app bijwerken", "privacybeleid", "algemene voorwaarden"
      ],
      pl: [
        "oceń naszą aplikację", "ankieta satysfakcji", "zaktualizuj aplikację", "zaktualizuj dane", "regulamin"
      ]
    }
  },
  {
    category: "INFORMATIONAL_BALANCE_AND_STATEMENTS",
    patterns: {
      pt: [
        "o seu saldo é", "o seu saldo e", "o seu saldo actual", "saldo atual", "saldo contabilístico",
        "extrato disponível", "extrato disponivel", "fatura disponível", "fatura disponivel", "documento disponível"
      ],
      en: [
        "your balance is", "current balance", "statement is ready", "e-statement available", "monthly statement",
        "account balance update", "document ready"
      ],
      es: [
        "tu saldo actual es", "saldo disponible", "extracto disponible", "factura disponible", "extracto mensual"
      ],
      fr: [
        "votre solde est", "solde disponible", "relevé disponible", "relevé mensuel", "facture disponible"
      ],
      de: [
        "ihr kontostand beträgt", "verfügbares guthaben", "kontoauszug verfügbar", "monatsabrechnung bereit"
      ],
      it: [
        "il tuo saldo è", "saldo disponibile", "estratto conto disponibile", "documento pronto"
      ],
      nl: [
        "uw saldo is", "beschikbaar saldo", "rekeningoverzicht gereed", "maandoverzicht"
      ],
      pl: [
        "twoje saldo wynosi", "dostępne środki", "wyciąg jest gotowy", "wyciąg miesięczny dostępny"
      ]
    }
  }
]

// Multi-Lingual Positive Inflow Intent Dictionary
export const INFLOW_INTENT_PATTERNS: Record<string, string[]> = {
  pt: [
    "entrada", "crédito", "credito", "recebida", "recebido", "recebeu", "recebeste", "transferência recebida",
    "transferencia recebida", "reembolso", "depósito", "deposito", "vencimento", "ordenado", "salário", "salario",
    "cashback", "mbway recebido", "mb way recebido", "enviou-te", "enviou-lhe", "enviou lhe", "recebeu transferência",
    "recebeu transferencia", "devolução", "devolucao", "rendimento", "ganho", "bonus", "bónus", "prémio recebido"
  ],
  en: [
    "refund", "refunded", "credit", "credited", "received", "received from", "salary", "payroll", "paycheck",
    "deposit", "deposited", "inflow", "cashback", "incoming transfer", "money received", "funds received", "dividend",
    "interest credited", "earnings", "sent you"
  ],
  es: [
    "ingreso", "ingreso en cuenta", "transferencia recibida", "bizum recibido", "nómina", "nomina", "abono",
    "bonificación", "bonificacion", "devolución", "te ha enviado"
  ],
  fr: [
    "virement reçu", "salaire", "dépôt", "depot", "avoir", "remboursement", "vous a envoyé"
  ],
  de: [
    "gutschrift", "einzahlung", "gehalt", "lohn", "überweisung erhalten", "ueberweisung erhalten", "erstattung", "rückerstattung"
  ],
  it: [
    "bonifico ricevuto", "stipendio", "accredito", "rimborso", "deposito", "ti ha inviato"
  ],
  nl: [
    "bijschrijving", "salaris", "storting", "terugbetaling", "ontvangen overschrijving"
  ],
  pl: [
    "wpływ", "wynagrodzenie", "przelew przychodzący", "zwrot", "wpłata", "uznanie rachunku"
  ]
}

/// Multi-Lingual Positive Outflow Intent Dictionary
export const OUTFLOW_INTENT_PATTERNS: Record<string, string[]> = {
  pt: [
    "saída", "saida", "débito", "debito", "compra", "compra com cartão", "compra cartao", "compra apple pay", "pagamento",
    "pagamento de serviços", "pagamento de servicos", "pagamento contactless", "transferência enviada",
    "transferencia enviada", "transferência realizada", "transferencia realizada", "débito direto", "debito direto",
    "levantamento", "levantamento multibanco", "mb way enviado", "mbway enviado", "envio mb way", "envio mbway",
    "autorização de débito", "comissão", "imposto do selo", "despesa", "gasto", "apple pay"
  ],
  en: [
    "spent", "debit", "debited", "withdrawal", "withdrew", "paid", "payment to", "payment sent", "charge",
    "charged", "purchase", "card purchase", "pos transaction", "direct debit", "fee", "transfer sent",
    "sent money to", "bill payment", "contactless payment", "apple pay purchase", "apple pay", "google pay purchase", "card transaction"
  ],
  es: [
    "cargo", "cargo en cuenta", "salida", "pago", "pago con tarjeta", "pago de servicios", "retirada",
    "retirada en cajero", "bizum enviado", "transferencia emitida", "recibo domiciliado", "gasto", "compra apple pay"
  ],
  fr: [
    "achat", "paiement", "paiement par carte", "retrait", "virement émis", "virement envoyé", "prélèvement", "prelevement", "dépense"
  ],
  de: [
    "ausgabe", "zahlung", "kartenzahlung", "lastschrift", "abhebung", "überweisung gesendet", "ueberweisung gesendet", "gebühr"
  ],
  it: [
    "addebito", "pagamento", "pagamento con carta", "prelievo", "bonifico inviato", "spesa"
  ],
  nl: [
    "afschrijving", "betaling", "pinbetaling", "geldopname", "overboeking verzonden", "incasso"
  ],
  pl: [
    "obciążenie", "płatność", "płatność kartą", "wypłata", "przelew wychodzący", "wydatek"
  ]
}

// ---------------------------------------------------------------------------
// LAYER 3: DYNAMIC GLOBAL BANK & FINTECH APP REGISTRY
// ---------------------------------------------------------------------------

export interface BankAppConfig {
  name: string
  packagePatterns: string[]
  preferredLanguage?: string
  stripPrefixes?: string[]
}

export const GLOBAL_BANK_APP_REGISTRY: BankAppConfig[] = [
  // Portugal & Spain
  { name: "Santander", packagePatterns: ["santander", "isban", "pt.santander", "es.santander"], preferredLanguage: "pt" },
  { name: "CGD", packagePatterns: ["cgd", "caixa.geral", "caixadireta"], preferredLanguage: "pt" },
  { name: "Millennium BCP", packagePatterns: ["millennium", "bcp", "bancobcp"], preferredLanguage: "pt" },
  { name: "ActivoBank", packagePatterns: ["activobank", "activo"], preferredLanguage: "pt" },
  { name: "Novo Banco", packagePatterns: ["novobanco", "bes"], preferredLanguage: "pt" },
  { name: "Banco CTT", packagePatterns: ["bancoctt", "ctt"], preferredLanguage: "pt" },
  { name: "BPI", packagePatterns: ["bancobpi", "bpi"], preferredLanguage: "pt" },
  { name: "Bankinter", packagePatterns: ["bankinter"], preferredLanguage: "pt" },
  { name: "Montepio", packagePatterns: ["montepio"], preferredLanguage: "pt" },
  { name: "Moey!", packagePatterns: ["moey", "creditoagricola"], preferredLanguage: "pt" },
  { name: "MB WAY", packagePatterns: ["mbway", "sibs"], preferredLanguage: "pt" },
  { name: "BBVA", packagePatterns: ["bbva"], preferredLanguage: "es" },
  { name: "CaixaBank", packagePatterns: ["caixabank", "lacaixa", "imagin"], preferredLanguage: "es" },
  { name: "Banco Sabadell", packagePatterns: ["sabadell", "bancosabadell"], preferredLanguage: "es" },

  // Global & FinTech
  { name: "Revolut", packagePatterns: ["revolut"], preferredLanguage: "en" },
  { name: "Wise", packagePatterns: ["wise", "transferwise"], preferredLanguage: "en" },
  { name: "N26", packagePatterns: ["n26", "number26"], preferredLanguage: "en" },
  { name: "PayPal", packagePatterns: ["paypal"], preferredLanguage: "en" },
  { name: "Monzo", packagePatterns: ["monzo"], preferredLanguage: "en" },
  { name: "Starling Bank", packagePatterns: ["starling"], preferredLanguage: "en" },
  { name: "Curve", packagePatterns: ["curve"], preferredLanguage: "en" },
  { name: "Apple Pay", packagePatterns: ["apple.passbook", "apple.wallet", "apple", "apple_pay", "apple-pay", "apple-shortcuts", "apple_shortcuts"], preferredLanguage: "en" },
  { name: "Google Wallet", packagePatterns: ["google.android.apps.walletnfcrel", "google.wallet", "google.pay"], preferredLanguage: "en" },

  // UK & USA
  { name: "Chase", packagePatterns: ["chase", "jpmorgan"], preferredLanguage: "en" },
  { name: "Barclays", packagePatterns: ["barclays"], preferredLanguage: "en" },
  { name: "HSBC", packagePatterns: ["hsbc"], preferredLanguage: "en" },
  { name: "Lloyds Bank", packagePatterns: ["lloyds"], preferredLanguage: "en" },
  { name: "NatWest", packagePatterns: ["natwest"], preferredLanguage: "en" },
  { name: "Citibank", packagePatterns: ["citibank", "citi"], preferredLanguage: "en" },
  { name: "Bank of America", packagePatterns: ["bankofamerica", "bofa"], preferredLanguage: "en" },
  { name: "Wells Fargo", packagePatterns: ["wellsfargo"], preferredLanguage: "en" },
  { name: "Capital One", packagePatterns: ["capitalone"], preferredLanguage: "en" },
  { name: "American Express", packagePatterns: ["americanexpress", "amex"], preferredLanguage: "en" },

  // Brazil & Latin America
  { name: "Nubank", packagePatterns: ["nubank", "nu"], preferredLanguage: "pt" },
  { name: "Itaú", packagePatterns: ["itau"], preferredLanguage: "pt" },
  { name: "Bradesco", packagePatterns: ["bradesco"], preferredLanguage: "pt" },
  { name: "Banco do Brasil", packagePatterns: ["bancodobrasil", "bb"], preferredLanguage: "pt" },
  { name: "Banco Inter", packagePatterns: ["bancointer", "inter"], preferredLanguage: "pt" },
  { name: "Mercado Pago", packagePatterns: ["mercadopago"], preferredLanguage: "es" },

  // Europe (France, Germany, Italy, Netherlands, Poland)
  { name: "BNP Paribas", packagePatterns: ["bnpparibas", "bnp"], preferredLanguage: "fr" },
  { name: "Société Générale", packagePatterns: ["societegenerale", "sg"], preferredLanguage: "fr" },
  { name: "Crédit Agricole", packagePatterns: ["creditagricole"], preferredLanguage: "fr" },
  { name: "Deutsche Bank", packagePatterns: ["deutschebank"], preferredLanguage: "de" },
  { name: "ING", packagePatterns: ["ing", "ingdiba", "ingbank"], preferredLanguage: "nl" },
  { name: "ABN AMRO", packagePatterns: ["abnamro"], preferredLanguage: "nl" },
  { name: "Rabobank", packagePatterns: ["rabobank"], preferredLanguage: "nl" },
  { name: "Intesa Sanpaolo", packagePatterns: ["intesasanpaolo"], preferredLanguage: "it" },
  { name: "UniCredit", packagePatterns: ["unicredit"], preferredLanguage: "it" },
  { name: "PKO Bank Polski", packagePatterns: ["pkobp", "iko"], preferredLanguage: "pl" },
  { name: "mBank", packagePatterns: ["mbank"], preferredLanguage: "pl" }
]

// ---------------------------------------------------------------------------
// CORE MULTI-LAYER EVALUATION PIPELINE
// ---------------------------------------------------------------------------

/**
 * Evaluates an incoming device/bank notification through the multi-layer filtering engine.
 */
export async function evaluateNotificationLayers(
  payload: NotificationPayload,
  options: {
    isProUser?: boolean
    aiProvider?: string
    customApiKey?: string
    /** Asked only when the AI layer is about to run. */
    mayUseAi?: () => Promise<boolean>
    userExclusionKeywords?: string[]
  } = {}
): Promise<FilterResult> {
  const combinedRaw = (payload.raw_text || `${payload.title || ""} - ${payload.text || ""}`).trim()
  const lowerRaw = combinedRaw.toLowerCase()
  const incomingApp = (payload.appName || payload.packageName || "").toLowerCase()

  // -------------------------------------------------------------------------
  // LAYER 0: INTERNAL SYSTEM & NON-FINANCIAL MESSAGING APP REJECTION
  // -------------------------------------------------------------------------
  if (
    incomingApp.includes(NATIVE_APP_ID) ||
    incomingApp.includes("telegram") ||
    incomingApp.includes("whatsapp") ||
    incomingApp.includes("discord") ||
    incomingApp.includes("signal") ||
    lowerRaw.includes("portfolio wrap") ||
    lowerRaw.includes("morning outlook")
  ) {
    return {
      isAccepted: false,
      layerMatched: 1,
      rejectionReason: "system_or_messaging_app",
      confidence: 1.0
    }
  }

  // -------------------------------------------------------------------------
  // LAYER 5: USER-DEFINED CUSTOM EXCLUSIONS (PRE-EMPTIVE)
  // -------------------------------------------------------------------------
  if (options.userExclusionKeywords && options.userExclusionKeywords.length > 0) {
    for (const customKw of options.userExclusionKeywords) {
      const cleanKw = customKw.trim().toLowerCase()
      if (cleanKw && lowerRaw.includes(cleanKw)) {
        return {
          isAccepted: false,
          layerMatched: 5,
          rejectionReason: `user_custom_filter: ${cleanKw}`,
          confidence: 1.0
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // LAYER 2: DYNAMIC MULTI-LINGUAL SEMANTIC DENYLIST TAXONOMY
  // -------------------------------------------------------------------------
  if (notPaid(combinedRaw)) {
    return { isAccepted: false, layerMatched: 2, rejectionReason: "not_executed", confidence: 0.95 }
  }

  const dash = combinedRaw.indexOf(" - ")
  const reading = payload.text
    ? readAlert(payload.title || "", payload.text)
    : readAlert(dash > 0 ? combinedRaw.slice(0, dash) : "", dash > 0 ? combinedRaw.slice(dash + 3) : combinedRaw)

  for (const categoryRule of MARKETING_AND_NON_TX_TAXONOMY) {
    // A purchase alert often ends with the balance that is left
    if (reading && categoryRule.category === "INFORMATIONAL_BALANCE_AND_STATEMENTS") continue
    for (const [lang, keywords] of Object.entries(categoryRule.patterns)) {
      for (const kw of keywords) {
        let isMatch = false
        if (kw.length <= 4) {
          const wordRegex = new RegExp(`\\b${kw}\\b`, "i")
          isMatch = wordRegex.test(lowerRaw)
        } else {
          isMatch = lowerRaw.includes(kw)
        }

        if (isMatch) {
          // Special exception: If it's a cashback payout/credit keyword with explicit inflow context
          if (kw === "cashback" && (lowerRaw.includes("credit") || lowerRaw.includes("crédito") || lowerRaw.includes("recebido"))) {
            continue
          }

          return {
            isAccepted: false,
            layerMatched: 2,
            rejectionReason: `${categoryRule.category} (${lang}): "${kw}"`,
            detectedLanguage: lang,
            confidence: 0.95
          }
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // LAYER 1: STRUCTURAL FINANCIAL TOKEN & AMOUNT EXTRACTION
  // -------------------------------------------------------------------------
  // Without a currency beside it, only a number with cents: the first number may be the card's
  const amountMatch = reading ? null : lowerRaw.match(/(?<![\d.,])(\d{1,3}(?:[.\s]\d{3})*,\d{2}|\d{1,3}(?:,\d{3})*\.\d{2}|\d+[.,]\d{2})(?![\d.,:])/)
  let extractedAmount: number | null = null

  if (amountMatch && amountMatch[1]) {
    const rawNumStr = amountMatch[1].replace(/\s/g, "")
    // Handle both European comma (14,50) and US dot (14.50)
    let normalized = rawNumStr
    if (normalized.includes(",") && normalized.includes(".")) {
      if (normalized.indexOf(",") < normalized.indexOf(".")) {
        normalized = normalized.replace(/,/g, "")
      } else {
        normalized = normalized.replace(/\./g, "").replace(",", ".")
      }
    } else if (normalized.includes(",")) {
      normalized = normalized.replace(",", ".")
    }

    const parsedNum = parseFloat(normalized)
    if (!isNaN(parsedNum) && parsedNum > 0 && parsedNum <= 1000000) {
      extractedAmount = parsedNum
    }
  }

  if (reading) extractedAmount = reading.amount

  // Check if text is just an OTP code (no monetary amount found)
  if (extractedAmount === null) {
    if (STRICT_OTP_REGEX.test(combinedRaw) && !FINANCIAL_CURRENCIES.some(c => combinedRaw.includes(c))) {
      return {
        isAccepted: false,
        layerMatched: 1,
        rejectionReason: "unanchored_otp_or_non_financial_number",
        confidence: 0.9
      }
    }
  }

  // -------------------------------------------------------------------------
  // LAYER 2 (POSITIVE): DETERMINISTIC FLOW DIRECTION (INFLOW VS OUTFLOW)
  // -------------------------------------------------------------------------
  let detectedFlow: "inflow" | "outflow" = "outflow"
  let hasPositiveInflow = false
  let hasPositiveOutflow = false

  for (const [, patterns] of Object.entries(INFLOW_INTENT_PATTERNS)) {
    if (patterns.some(p => lowerRaw.includes(p))) {
      hasPositiveInflow = true
      break
    }
  }

  for (const [, patterns] of Object.entries(OUTFLOW_INTENT_PATTERNS)) {
    if (patterns.some(p => lowerRaw.includes(p))) {
      hasPositiveOutflow = true
      break
    }
  }

  if (hasPositiveInflow && !hasPositiveOutflow) {
    detectedFlow = "inflow"
  } else {
    detectedFlow = "outflow"
  }

  // -------------------------------------------------------------------------
  // LAYER 3: DYNAMIC GLOBAL BANK APP ADAPTATION & MERCHANT EXTRACTION
  // -------------------------------------------------------------------------
  let detectedBankName: string | null = null
  for (const app of GLOBAL_BANK_APP_REGISTRY) {
    if (app.packagePatterns.some(p => incomingApp.includes(p))) {
      detectedBankName = app.name
      break
    }
  }

  // -------------------------------------------------------------------------
  // LAYER 4: REAL-TIME AI SEMANTIC DISAMBIGUATION (FOR PRO / COMPLEX ALERTS)
  // -------------------------------------------------------------------------
  // A short, plain alert was already read in full: no AI, no wait, nothing leaves the server
  if (reading && combinedRaw.length <= 200 && !/ganh|oferta|aproveit|desconto|\brecebe\b|promo|offer|reward/i.test(combinedRaw)) {
    return {
      isAccepted: true,
      layerMatched: 2,
      extractedAmount: reading.amount,
      extractedMerchant: reading.merchant ?? detectedBankName,
      flowDirection: reading.flow,
      confidence: 0.97,
    }
  }

  if (options.isProUser && combinedRaw.length >= 10 && (!options.mayUseAi || await options.mayUseAi())) {
    try {
      const aiPrompt = `
You are the universal multi-lingual financial notification filter for Veril.
Analyze this notification from an app / bank (${incomingApp || "mobile device"}):
"${combinedRaw.slice(0, 600)}"

CRITICAL CLASSIFICATION RULE:
1. Determine if this represents an ACTUAL EXECUTED financial transaction in fiat money (payment, card purchase, debit, incoming transfer, deposit, or paycheck).
2. Set "is_actual_transaction": false if this is:
   - Marketing, advertising, loan or credit card offers, interest rate simulations
   - Loyalty points, reward points, cashback campaign points, scratchcards, games, raffles (e.g. Esfera, Clube Santander, miles)
   - 2FA / OTP codes, password reset requests
   - General balance summaries, monthly statement is ready alerts, customer satisfaction surveys
3. Extract the clean store/merchant/sender name and numerical amount in any language.

Respond ONLY with this JSON structure:
{
  "is_actual_transaction": boolean,
  "rejection_reason": string | null,
  "merchant": string,
  "amount": number | null,
  "type": "outflow" | "inflow",
  "confidence": number
}
      `
      const aiResText = await generateAIContent(aiPrompt, {
        jsonMode: true,
        modelType: "flash",
        provider: options.aiProvider,
        customKey: options.customApiKey
      })

      const parsed = JSON.parse(aiResText)

      if (parsed.is_actual_transaction === false) {
        return {
          isAccepted: false,
          layerMatched: 4,
          rejectionReason: parsed.rejection_reason || "ai_classified_non_transaction",
          confidence: parsed.confidence || 0.95
        }
      }

      return {
        isAccepted: true,
        layerMatched: 4,
        extractedAmount: reading?.amount ?? (typeof parsed.amount === "number" ? parsed.amount : extractedAmount),
        extractedMerchant: parsed.merchant || detectedBankName || "Card Purchase",
        flowDirection: parsed.type === "inflow" ? "inflow" : "outflow",
        confidence: parsed.confidence || 0.98
      }
    } catch (aiErr) {
      console.warn("[NotificationFilterEngine] AI disambiguation fallback to deterministic layers:", aiErr)
    }
  }

  // -------------------------------------------------------------------------
  // DETERMINISTIC ACCEPTANCE RETURN
  // -------------------------------------------------------------------------
  return {
    isAccepted: true,
    layerMatched: 2,
    extractedAmount: extractedAmount,
    extractedMerchant: reading?.merchant ?? detectedBankName,
    flowDirection: reading?.flow ?? detectedFlow,
    confidence: extractedAmount !== null ? 0.9 : 0.75
  }
}
