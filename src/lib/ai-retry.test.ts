import { describe, expect, it } from "vitest"
import { retryWaitMs } from "./ai-retry"

const MINUTE = 65_000

describe("retryWaitMs", () => {
  it("waits for the model that frees up first", () => {
    expect(retryWaitMs(["429 Please retry in 30.08s. [", "429 Please retry in 13.3s. ["], MINUTE)).toBe(13800)
  })
  it("waits out a whole minute when everybody asked at once", () => {
    expect(retryWaitMs(["429 Please retry in 58s."], MINUTE)).toBe(58500)
  })
  it("ignores a daily limit when another model only needs seconds", () => {
    expect(retryWaitMs(["429 Please retry in 7h7m13.47s. [", "429 Please retry in 5s."], MINUTE)).toBe(5500)
  })
  it("tries again shortly when a model was overloaded or gave no time", () => {
    expect(retryWaitMs(["[503 Service Unavailable] This model is currently experiencing high demand"], MINUTE)).toBe(4000)
    expect(retryWaitMs(["[429 Too Many Requests] Resource has been exhausted"], MINUTE)).toBe(4000)
  })
  it("gives up without enough time left, on a daily limit or on another error", () => {
    expect(retryWaitMs(["429 Please retry in 50s."], 20_000)).toBeNull()
    expect(retryWaitMs(["429 Please retry in 7h7m13.47s."], MINUTE)).toBeNull()
    expect(retryWaitMs(["API key not valid"], MINUTE)).toBeNull()
  })
})
