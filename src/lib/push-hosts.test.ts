import { expect, it } from "vitest"
import { isPushEndpoint } from "./push-hosts"

it("accepts only the browsers' own push services", () => {
  for (const ok of ["https://fcm.googleapis.com/fcm/send/abc", "https://updates.push.services.mozilla.com/wpush/v2/x", "https://web.push.apple.com/Q", "https://wns2-par02p.notify.windows.com/w/?token=x"]) expect(isPushEndpoint(ok), ok).toBe(true)
  for (const no of ["http://fcm.googleapis.com/x", "https://example.com/x", "https://fcm.googleapis.com.evil.com/x", "https://evilgoogleapis.com/x", "https://a@fcm.googleapis.com/x", "https://fcm.googleapis.com:8080/x", "x", null]) expect(isPushEndpoint(no), String(no)).toBe(false)
})
