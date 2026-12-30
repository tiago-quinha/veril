import { NextResponse } from "next/server"
import { generateAIContent } from "@/lib/ai-bridge"
import { verifyAndConsumeQuota } from "@/lib/server-auth"

const MAX_IMAGE_BASE64_BYTES = 7 * 1024 * 1024 // ~5MB raw image

export async function POST(request: Request) {
  try {
    const auth = await verifyAndConsumeQuota(request)
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.reason || "Unauthorized" },
        { status: auth.userId ? 403 : 401 }
      )
    }

    const body = await request.json().catch(() => ({}))
    const { imageBase64, imageUrl, mimeType = "image/jpeg" } = body

    if (!imageBase64 && !imageUrl) {
      return NextResponse.json(
        { error: "Image data (imageBase64 or imageUrl) is required for receipt parsing" },
        { status: 400 }
      )
    }

    if (typeof imageBase64 === "string" && imageBase64.length > MAX_IMAGE_BASE64_BYTES) {
      return NextResponse.json(
        { error: "Receipt image exceeds 5MB limit" },
        { status: 413 }
      )
    }

    const aiProvider = auth.aiProvider || "gemini"
    const customApiKey = auth.customApiKey || ""

    const cleanBase64 = imageBase64 ? imageBase64.replace(/^data:image\/[a-z]+;base64,/, "") : ""

    const prompt = `You are the high-precision Veril Receipt OCR & Deconstruction Engine.
Examine this receipt image carefully. Extract the merchant/supermarket name, execution date, total transaction sum, and itemized product breakdown.

For each item, determine:
1. Item name (clean, concise)
2. Item cost (positive number)
3. Suggested category from standard personal finance categories:
   - "Groceries & Food"
   - "Household & Cleaning"
   - "Personal Care & Health"
   - "Dining & Coffee"
   - "Social & Leisure"
   - "Fuel & Transport"
   - "Electronics & Office"
   - "Other"

Return ONLY a valid, raw JSON object with NO markdown code fences, NO backticks, and NO conversational text:
{
  "merchant": "Store Name",
  "date": "YYYY-MM-DD",
  "total": 12.50,
  "currency": "EUR",
  "items": [
    { "name": "Milk & Bread", "amount": 3.20, "suggestedCategory": "Groceries & Food" },
    { "name": "Dish Soap", "amount": 2.50, "suggestedCategory": "Household & Cleaning" }
  ]
}`

    // Call vision AI
    const rawAiOutput = await generateAIContent(prompt, {
      provider: aiProvider,
      customKey: customApiKey,
      imageBase64: cleanBase64,
      imageMimeType: mimeType
    })

    const cleanOutput = rawAiOutput.replace(/```json/g, "").replace(/```/g, "").trim()
    const parsedData = JSON.parse(cleanOutput)

    return NextResponse.json({
      success: true,
      merchant: parsedData.merchant || "Unknown Store",
      date: parsedData.date || new Date().toISOString().split("T")[0],
      total: Number(parsedData.total) || 0,
      currency: parsedData.currency || "EUR",
      items: Array.isArray(parsedData.items) ? parsedData.items : []
    })
  } catch (error: any) {
    console.error("[Receipt Parse API Error]:", error)
    return NextResponse.json(
      { error: error.message || "Failed to analyze receipt image" },
      { status: 500 }
    )
  }
}
