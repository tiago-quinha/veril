import { fileURLToPath } from "node:url"
import { defineConfig } from "vitest/config"

// Cycle and projection dates use local time, so pin the zone to get the same results everywhere.
process.env.TZ = "UTC"

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
})
