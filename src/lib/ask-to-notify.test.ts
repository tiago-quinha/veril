import { expect, it, vi } from "vitest"
const local = vi.hoisted(() => ({ requestPermissions: vi.fn(), checkPermissions: vi.fn() }))
vi.mock("@capacitor/core", () => ({ Capacitor: { isNativePlatform: () => true } }))
vi.mock("@capacitor/local-notifications", () => ({ LocalNotifications: local }))
import { allowNativeAlerts } from "./ask-to-notify"

// Registering with Firebase closed the app: it has no Firebase project, and its alerts are made on the phone
it("asks only for the phone's own permission", async () => {
  local.requestPermissions.mockResolvedValueOnce({ display: "granted" }).mockResolvedValueOnce({ display: "denied" })
  expect(await allowNativeAlerts()).toBe(true)
  expect(await allowNativeAlerts()).toBe(false)
})
