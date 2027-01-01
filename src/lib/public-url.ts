import { lookup } from "node:dns/promises"
import { BlockList, isIP } from "node:net"

const PRIVATE = new BlockList()
for (const [net, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 3],
] as const) PRIVATE.addSubnet(net, bits, "ipv4")
for (const [net, bits] of [["::", 127], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8], ["64:ff9b::", 96]] as const) {
  PRIVATE.addSubnet(net, bits, "ipv6")
}

/** BlockList also matches IPv4-mapped IPv6 addresses against the IPv4 ranges. */
export function isPrivateAddress(address: string): boolean {
  const family = isIP(address)
  return family === 0 || PRIVATE.check(address, family === 4 ? "ipv4" : "ipv6")
}

type Resolve = (hostname: string) => Promise<{ address: string }[]>

/** Throws unless every address behind the URL is on the public internet. */
export async function assertPublicUrl(url: string, resolve: Resolve = (host) => lookup(host, { all: true })) {
  const host = new URL(url).hostname.replace(/^\[|\]$/g, "")
  const addresses = isIP(host) ? [{ address: host }] : await resolve(host)
  if (addresses.length === 0 || addresses.some((a) => isPrivateAddress(a.address))) {
    throw new Error("The Ollama endpoint must be a public address.")
  }
}
