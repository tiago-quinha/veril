import { describe, expect, it } from "vitest"
import { captureMessage } from "./capture-message"
import { voiceOf } from "./voice"

describe("voiceOf", () => {
  it("speaks each person's language, whatever the server's is", () => {
    const say = (locale: string) => captureMessage("€", { safeDaily: 12.5 }, voiceOf(locale))
    expect(say("en-GB")).toBe("You can spend €12.50 a day until payday.")
    expect(say("pt-PT")).toContain("€12,50")
    expect(say("pt-PT")).not.toBe(say("en-GB"))
  })
})
