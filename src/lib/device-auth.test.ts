import { beforeAll, describe, expect, it } from "vitest"
import { currentDeviceToken, isDeviceTokenValid, resetDeviceTokens } from "./device-auth"

const ID = "11111111-2222-3333-4444-555555555555"
const fakeAdmin = (preferences: any) => {
  const row = { notification_preferences: preferences }
  return {
    row,
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row, error: null }) }) }),
      update: (changes: any) => ({ eq: async () => { Object.assign(row, changes); return { error: null } } }),
    }),
  }
}

beforeAll(() => { process.env.DEVICE_SYNC_SECRET = "test-secret" })

describe("device tokens", () => {
  it("keeps working until the person disconnects, then only the new one does", async () => {
    const admin = fakeAdmin({ last_sent: { a: 1 } })
    const first = await currentDeviceToken(admin, ID)
    expect(await isDeviceTokenValid(admin, ID, first)).toBe(true)
    const second = await resetDeviceTokens(admin, ID, 1000)
    expect(await isDeviceTokenValid(admin, ID, first)).toBe(false)
    expect(await isDeviceTokenValid(admin, ID, second)).toBe(true)
    expect(admin.row.notification_preferences.last_sent).toEqual({ a: 1 })
  })
  it("refuses a missing token and an id that is not one", async () => {
    expect(await isDeviceTokenValid(fakeAdmin(null), ID, "")).toBe(false)
    expect(await isDeviceTokenValid(fakeAdmin(null), "x", "y")).toBe(false)
  })
})
