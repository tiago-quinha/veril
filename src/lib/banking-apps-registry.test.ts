import { readFileSync } from "node:fs"
import { expect, it } from "vitest"
import { BANKING_APPS_REGISTRY } from "./banking-apps-registry"

// Android hides every app that the manifest does not name, so a bank missing there can never be picked
it("names every Portuguese bank in the Android manifest", () => {
  const manifest = readFileSync("android/app/src/main/AndroidManifest.xml", "utf8")
  const unverified = ["banco_invest"] // not found on the Play Store
  const missing = BANKING_APPS_REGISTRY.filter((b) => b.region === "Portugal" && !unverified.includes(b.id) && !manifest.includes(`"${b.package}"`))
  expect(missing.map((b) => b.id)).toEqual([])
})
