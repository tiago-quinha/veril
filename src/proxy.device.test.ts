import { describe, expect, it } from "vitest"
import { NextRequest } from "next/server"
import { proxy } from "./proxy"

const token = "0123456789abcdef0123456789abcdef"

describe("Android background requests", () => {
  it("moves the device token from the path into the header the routes check", async () => {
    const res = await proxy(new NextRequest(`https://getveril.com/d/${token}/api/notifications/daily-outlook?userId=u1&source=native_android`))
    expect(res.headers.get("x-middleware-rewrite")).toBe("https://getveril.com/api/notifications/daily-outlook?userId=u1&source=native_android")
    expect(res.headers.get("x-middleware-request-x-device-secret")).toBe(token)
  })
})
