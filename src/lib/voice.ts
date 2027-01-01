import { getLocale, resolveLocale, translate } from "./i18n"

/** Words and numbers for one person. The server speaks to many at once, so it cannot use the app-wide language. */
export interface Voice {
  locale: string
  t: (text: string, vars?: Record<string, unknown>) => string
  dec: (value: number, digits?: number) => string
}

export function voiceOf(locale: string): Voice {
  return {
    locale,
    t: (text, vars) => translate(locale, text, vars),
    dec: (value, digits = 2) => value.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits }),
  }
}

/** The language of the app on this screen. */
export const appVoice = () => voiceOf(getLocale())

export async function voiceFor(admin: any, userId: string): Promise<Voice> {
  const { data } = await admin.from("profiles").select("language").eq("id", userId).maybeSingle()
  return voiceOf(resolveLocale(data?.language))
}
