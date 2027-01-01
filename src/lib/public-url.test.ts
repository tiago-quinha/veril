import { describe, expect, it } from "vitest"
import { assertPublicUrl, isPrivateAddress } from "./public-url"

const resolvesTo = (...addresses: string[]) => async () => addresses.map((address) => ({ address }))

describe("isPrivateAddress", () => {
  it.each(["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.100.100.200", "0.0.0.0", "::1", "::", "fd00:ec2::254", "fe80::1", "::ffff:127.0.0.1", "::ffff:7f00:1"])(
    "refuses %s", (ip) => expect(isPrivateAddress(ip)).toBe(true))

  it.each(["8.8.8.8", "93.184.216.34", "2606:4700:4700::1111"])(
    "allows %s", (ip) => expect(isPrivateAddress(ip)).toBe(false))
})

describe("assertPublicUrl", () => {
  it("accepts a name that only points to public addresses", async () => {
    await expect(assertPublicUrl("https://ollama.example.com", resolvesTo("93.184.216.34"))).resolves.toBeUndefined()
  })

  it("refuses a public looking name that points inside the network", async () => {
    await expect(assertPublicUrl("https://sneaky.example.com", resolvesTo("93.184.216.34", "10.0.0.5"))).rejects.toThrow("public")
  })

  it("checks a literal address without looking it up", async () => {
    await expect(assertPublicUrl("http://[::ffff:127.0.0.1]:11434", resolvesTo("8.8.8.8"))).rejects.toThrow("public")
  })
})
