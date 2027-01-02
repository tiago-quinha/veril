import { describe, expect, it } from "vitest"
import { needsCaptureSetup } from "./capture-setup"

const ready = { androidApp: true, onboarded: true, isPro: true, isDemo: false, granted: false, alreadyAsked: false }

describe("needsCaptureSetup", () => {
  it("asks someone who signed up on the website and then installed the app", () => {
    expect(needsCaptureSetup(ready)).toBe(true)
  })
  it.each([
    ["the browser", { androidApp: false }],
    ["an account still in onboarding, which asks by itself", { onboarded: false }],
    ["a free account, which cannot use it", { isPro: false }],
    ["the demo", { isDemo: true }],
    ["a phone that already allows it", { granted: true }],
    ["someone who chose not now", { alreadyAsked: true }],
  ])("leaves out %s", (_, change) => {
    expect(needsCaptureSetup({ ...ready, ...change })).toBe(false)
  })
})
