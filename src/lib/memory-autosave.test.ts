import { describe, it, expect } from "vitest"
import { createSaveQueue, expiryFromOption } from "./memory-autosave"

describe("expiryFromOption", () => {
  const now = Date.UTC(2026, 0, 1)
  it("turns a duration into a date", () => {
    expect(expiryFromOption("1week", "", now)).toBe("2026-01-08T00:00:00.000Z")
    expect(expiryFromOption("custom", "10", now)).toBe("2026-01-11T00:00:00.000Z")
    expect(expiryFromOption("permanent", "", now)).toBeNull()
  })
})

describe("createSaveQueue", () => {
  it("runs saves one at a time, in order, even after a failure", async () => {
    const enqueue = createSaveQueue()
    const log: string[] = []
    const slow = enqueue(async () => {
      await new Promise((r) => setTimeout(r, 10))
      log.push("first")
      throw new Error("offline")
    })
    const fast = enqueue(async () => { log.push("second") })
    await expect(slow).rejects.toThrow("offline")
    await fast
    expect(log).toEqual(["first", "second"])
  })
})
