/** The push services browsers use. Any other address would have our server call wherever someone asked. */
const HOSTS = [/(^|\.)googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/]

export const MAX_DEVICES = 10

export function isPushEndpoint(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== "string" || endpoint.length > 1000) return false
  try {
    const url = new URL(endpoint)
    return url.protocol === "https:" && !url.port && !url.username && HOSTS.some((host) => host.test(url.hostname))
  } catch {
    return false
  }
}
