import { describe, expect, it } from "vitest"
import { encodeWav } from "./wav"

describe("encodeWav", () => {
  it("writes a mono 16-bit PCM WAV file", async () => {
    const bytes = new Uint8Array(await encodeWav(new Float32Array([0, 1, -1, 2]), 16000).arrayBuffer())
    const view = new DataView(bytes.buffer)
    const tag = (at: number) => String.fromCharCode(...bytes.slice(at, at + 4))

    expect([tag(0), tag(8), tag(12), tag(36)]).toEqual(["RIFF", "WAVE", "fmt ", "data"])
    expect(view.getUint32(4, true)).toBe(bytes.length - 8)
    expect(view.getUint16(22, true)).toBe(1) // channels
    expect(view.getUint32(24, true)).toBe(16000)
    expect(view.getUint16(34, true)).toBe(16) // bits
    expect(view.getUint32(40, true)).toBe(8)
    // samples outside [-1, 1] are clipped
    expect([44, 46, 48, 50].map((at) => view.getInt16(at, true))).toEqual([0, 32767, -32768, 32767])
  })
})
