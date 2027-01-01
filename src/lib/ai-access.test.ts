import { describe, expect, it } from "vitest"
import { allowDaily, ownKeyCovers } from "./ai-access"

describe("ownKeyCovers", () => {
  it("is unmetered when the person's own key pays for the call", () => {
    expect(ownKeyCovers("sk-mine", "openai")).toBe(true)
    expect(ownKeyCovers("AIza-mine", "")).toBe(true)
    expect(ownKeyCovers("http://my-box:11434", "ollama")).toBe(true)
  })
  it("stays metered without a key", () => {
    expect(ownKeyCovers("", "openai")).toBe(false)
  })
  it("stays metered where the server's key would be used anyway", () => {
    expect(ownKeyCovers("junk", "ollama", ["gemini", "openai", "groq"])).toBe(false)
    expect(ownKeyCovers("junk", "nonsense")).toBe(false)
  })
})

describe("allowDaily", () => {
  it("stops at the daily cap and starts again the next day", () => {
    const day1 = new Date("2027-01-01T10:00:00Z")
    expect([1, 2, 3].map(() => allowDaily("u", 2, day1))).toEqual([true, true, false])
    expect(allowDaily("u", 2, new Date("2027-01-02T00:00:01Z"))).toBe(true)
  })
})
