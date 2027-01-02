import { describe, expect, it } from "vitest"
import { metadata as login } from "./login/layout"
import { metadata as signup } from "./signup/layout"
import { metadata as privacy } from "./privacy/layout"
import { metadata as terms } from "./terms/layout"
import { metadata as applePay } from "./shortcuts/apple-pay/layout"
import sitemap from "./sitemap"

describe("what search engines are told", () => {
  it("sends the sign-in pages to the home address", () => {
    expect(login.alternates?.canonical).toBe("/")
    expect(signup.alternates?.canonical).toBe("/")
  })

  it("gives every other public page its own title and description", () => {
    const pages = [privacy, terms, applePay]
    expect(new Set(pages.map((p) => p.title)).size).toBe(3)
    expect(new Set(pages.map((p) => p.description)).size).toBe(3)
  })

  it("lists only pages that are their own address", () => {
    const urls = sitemap().map((entry) => entry.url)
    expect(urls).toContain("https://getveril.com")
    expect(urls.some((url) => /login|signup/.test(url))).toBe(false)
  })
})
