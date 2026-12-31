import { validateHeaderValue } from "node:http"
import { expect, it } from "vitest"
import { stripe } from "./stripe"

it("sends an app name that is a valid HTTP header", () => {
  const appInfo = (stripe as any).getAppInfoAsString()
  expect(appInfo).toContain("Veril")
  expect(() => validateHeaderValue("User-Agent", appInfo)).not.toThrow()
})
