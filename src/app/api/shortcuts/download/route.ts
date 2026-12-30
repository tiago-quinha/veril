import { NextResponse } from "next/server"

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const userId = searchParams.get("userId") || ""
  const origin = request.headers.get("origin") || request.headers.get("host") || "https://getveril.vercel.app"
  const baseUrl = origin.startsWith("http") ? origin : `https://${origin}`
  const targetWebhook = `${baseUrl}/api/transactions/device-push?userId=${userId}`

  // Apple Shortcut definition JSON metadata
  const shortcutMetadata = {
    name: "Veril Sync",
    version: "2.0",
    description: "Automated Apple Pay transaction ingest for Veril",
    targetWebhook,
    instructions: [
      "1. In Apple Shortcuts, tap 'Automation' > '+'",
      "2. Select 'Transaction' > Card: Any > Run Immediately",
      "3. Set Action: 'Get Contents of URL' > POST to your Veril webhook",
    ],
  }

  // Return formatted JSON or trigger shortcut scheme
  return NextResponse.json(shortcutMetadata, {
    headers: {
      "Content-Disposition": 'inline; filename="Veril_Sync.json"',
    },
  })
}
