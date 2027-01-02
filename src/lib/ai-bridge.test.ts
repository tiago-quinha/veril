import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const ask = vi.hoisted(() => vi.fn())
vi.mock("@google/generative-ai", () => ({
  GoogleGenerativeAI: class { getGenerativeModel() { return { generateContent: ask } } },
}))
import { generateAIContent } from "./ai-bridge"

const busy = () => Promise.reject(new Error("[429 Too Many Requests] Please retry in 50s."))
const overloaded = () => Promise.reject(new Error("[503 Service Unavailable] high demand"))
const answer = () => Promise.resolve({ response: { text: () => "42" } })

describe("generateAIContent when every model is busy", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubEnv("GOOGLE_GEMINI_API_KEY", "test")
    vi.spyOn(console, "warn").mockImplementation(() => {})
    ask.mockReset()
  })
  afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.restoreAllMocks() })

  it("keeps trying until one answers, past an overload and a full minute limit", async () => {
    const started = Date.now()
    ask.mockImplementation(() => {
      const waited = Date.now() - started
      return waited < 4000 ? overloaded() : waited < 50_000 ? busy() : answer()
    })
    const result = generateAIContent("?", { waitWhenBusy: true })
    await vi.advanceTimersByTimeAsync(70_000)
    expect(await result).toBe("42")
  })
  it("gives up after about a minute", async () => {
    ask.mockImplementation(busy)
    const result = generateAIContent("?", { waitWhenBusy: true }).catch((e) => e.message)
    await vi.advanceTimersByTimeAsync(70_000)
    expect(await result).toContain("429")
  })
  it("does not wait when nobody is waiting for the answer", async () => {
    ask.mockImplementation(busy)
    await expect(generateAIContent("?")).rejects.toThrow("429")
  })
})
