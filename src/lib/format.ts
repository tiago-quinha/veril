import { dec } from "./i18n"
export const SUPPORTED_CURRENCIES: Record<string, { symbol: string; name: string }> = {
  EUR: { symbol: "€", name: "Euro (€)" },
  USD: { symbol: "$", name: "US Dollar ($)" },
  GBP: { symbol: "£", name: "British Pound (£)" },
  BRL: { symbol: "R$", name: "Brazilian Real (R$)" },
  CAD: { symbol: "C$", name: "Canadian Dollar (C$)" },
  AUD: { symbol: "A$", name: "Australian Dollar (A$)" },
  JPY: { symbol: "¥", name: "Japanese Yen (¥)" },
  CHF: { symbol: "CHF", name: "Swiss Franc (CHF)" },
};

export const SUPPORTED_LANGUAGES: Record<string, { name: string }> = {
  "pt-PT": { name: "Português (Portugal)" },
  "pt-BR": { name: "Português (Brasil)" },
  "en-GB": { name: "English" },
};

export function getCurrencySymbol(currencyCode: string = "EUR"): string {
  return SUPPORTED_CURRENCIES[currencyCode]?.symbol || currencyCode || "€";
}

export function formatCurrency(amount: number | string, currencyCode: string = "EUR", decimals: number = 2): string {
  const num = typeof amount === "string" ? parseFloat(amount) : amount;
  if (isNaN(num)) return `${getCurrencySymbol(currencyCode)}${dec(0)}`;
  const symbol = getCurrencySymbol(currencyCode);
  const formattedNum = dec(Math.abs(num), decimals);
  return num < 0 ? `-${symbol}${formattedNum}` : `${symbol}${formattedNum}`;
}

export const PRO_PRICING: Record<string, { amount: string }> = {
  EUR: { amount: "4.99" },
  USD: { amount: "5.50" },
  GBP: { amount: "4.50" },
  BRL: { amount: "29.50" },
  CAD: { amount: "7.50" },
  AUD: { amount: "8.50" },
  JPY: { amount: "800" },
  CHF: { amount: "4.50" },
};

export function getProPrice(currencyCode: string = "EUR"): { amount: string; symbol: string; formatted: string } {
  // Any other currency pays in euros: 4.99 of a weaker one would be next to nothing
  if (!PRO_PRICING[currencyCode]) return getProPrice("EUR");
  const symbol = getCurrencySymbol(currencyCode);
  const info = PRO_PRICING[currencyCode];
  if (info) {
    return { amount: info.amount, symbol, formatted: `${symbol}${info.amount.includes(".") ? dec(Number(info.amount)) : info.amount}` };
  }
  return { amount: "4.99", symbol, formatted: `${symbol}${dec(4.99)}` };
}

export function formatDate(dateStr: string | Date, locale: string = "en-US"): string {
  try {
    const d = typeof dateStr === "string" ? new Date(dateStr) : dateStr;
    return d.toLocaleDateString(locale, { year: "numeric", month: "short", day: "numeric" });
  } catch {
    return String(dateStr);
  }
}

