import { describe, expect, it, vi } from "vitest"
import { NextRequest } from "next/server"
import { proxy } from "./proxy"

const session = vi.hoisted(() => ({ demo: true }))
vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: "u1", app_metadata: session.demo ? { demo: true } : {} } }, error: null }) },
  }),
}))

const post = (path: string) => proxy(new NextRequest(`https://getveril.com${path}`, { method: "POST" }))

describe("demo accounts", () => {
  it("cannot reach routes that move money or send things", async () => {
    session.demo = true
    for (const path of ["/api/stripe/checkout", "/api/stripe/create-intent", "/api/stripe/create-setup-intent",
      "/api/stripe/portal", "/api/user/subscription", "/api/feedback", "/api/push/subscribe", "/api/user/sync-token"]) {
      expect((await post(path)).status, path).toBe(403)
    }
  })

  it("leaves real users and the Stripe webhook alone", async () => {
    session.demo = false
    expect((await post("/api/stripe/checkout")).status).toBe(200)
    session.demo = true
    expect((await post("/api/stripe/webhook")).status).toBe(200)
  })
})
