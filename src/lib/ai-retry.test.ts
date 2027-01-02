import { describe, expect, it } from "vitest"
import { retryWaitMs } from "./ai-retry"

describe("retryWaitMs", () => {
  it("waits for the model that frees up first", () => {
    expect(retryWaitMs(["429 Please retry in 30.08s. [", "429 Please retry in 13.3s. ["])).toBe(13800)
  })
  it("ignores a daily limit when another model only needs seconds", () => {
    expect(retryWaitMs(["429 Please retry in 7h7m13.47s. [", "429 Please retry in 5s."])).toBe(5500)
  })
  it("tries again shortly when a model was overloaded", () => {
    expect(retryWaitMs(["[503 Service Unavailable] This model is currently experiencing high demand"])).toBe(2000)
  })
  it("gives up when nobody would wait that long, or the error is another one", () => {
    expect(retryWaitMs(["429 Please retry in 50s."])).toBeNull()
    expect(retryWaitMs(["429 Please retry in 7h7m13.47s."])).toBeNull()
    expect(retryWaitMs(["API key not valid"])).toBeNull()
  })
})
