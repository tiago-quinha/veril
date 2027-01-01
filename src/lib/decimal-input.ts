/** What was typed in a money field, as a plain number text ("50,5" and "1.250,50" become "50.5" and "1250.50"). */
export function toPlainDecimal(typed: string): string {
  const text = typed.replace(/[^\d.,-]/g, "").replace(/(?!^)-/g, "")
  const last = Math.max(text.lastIndexOf(","), text.lastIndexOf("."))
  if (last === -1) return text
  return `${text.slice(0, last).replace(/[.,]/g, "")}.${text.slice(last + 1)}`
}

/** The same text with the separator the person writes with. */
export const showDecimal = (value: string | number, locale: string) =>
  locale.startsWith("pt") ? String(value).replace(".", ",") : String(value)
