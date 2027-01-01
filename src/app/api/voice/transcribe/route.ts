import { NextResponse } from "next/server";
import { generateAIContent } from "@/lib/ai-bridge";
import { verifyAndConsumeQuota } from "@/lib/server-auth";

const MAX_AUDIO_BASE64_BYTES = 12 * 1024 * 1024; // ~9 MB raw audio (~60s opus/mp4)

export async function POST(request: Request) {
  try {
    const { allowed, reason, customApiKey, aiProvider } = await verifyAndConsumeQuota(request, { ownKeyProviders: ["gemini", "openai", "groq"] });

    if (!allowed) {
      return NextResponse.json({ error: reason || "Unauthorized" }, { status: 403 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body.audioBase64 !== "string" || !body.audioBase64.trim()) {
      return NextResponse.json({ error: "No audio payload provided" }, { status: 400 });
    }

    const audioBase64 = body.audioBase64.replace(/^data:audio\/[^;]+;base64,/, "").trim();
    if (audioBase64.length > MAX_AUDIO_BASE64_BYTES) {
      return NextResponse.json({ error: "Audio clip is too long (max 60 seconds)." }, { status: 413 });
    }

    // Normalize MIME type (strip codec suffix like ';codecs=opus' which Gemini rejects)
    const rawMime = typeof body.mimeType === "string" && body.mimeType ? body.mimeType : "audio/webm";
    const cleanMime = rawMime.split(";")[0].trim().toLowerCase() || "audio/webm";
    const mode: "chat" | "ingest" = body.mode === "ingest" ? "ingest" : "chat";

    // A saved personal key decides the provider too: a header must not swap it for the server's key
    const provider = (aiProvider || (customApiKey ? "gemini" : request.headers.get("x-ai-provider")) || "gemini").toLowerCase();
    const customKey = (customApiKey || request.headers.get("x-custom-api-key") || "").trim();

    // 1. Groq / OpenAI Whisper path when user explicitly selected Groq or OpenAI
    if (provider === "groq" || provider === "openai") {
      const apiKey =
        customKey ||
        (provider === "groq" ? process.env.GROQ_API_KEY : process.env.OPENAI_API_KEY) ||
        "";

      if (apiKey) {
        const audioBuffer = Buffer.from(audioBase64, "base64");
        const ext = cleanMime.includes("mp4")
          ? "m4a"
          : cleanMime.includes("wav")
            ? "wav"
            : cleanMime.includes("ogg")
              ? "ogg"
              : "webm";

        const formData = new FormData();
        formData.append("file", new Blob([audioBuffer], { type: cleanMime }), `voice.${ext}`);
        formData.append("model", provider === "groq" ? "whisper-large-v3-turbo" : "whisper-1");
        // Omit 'language' so Whisper auto-detects ANY language (PT-PT, EN, ES, FR, etc.)
        if (mode === "ingest") {
          formData.append(
            "prompt",
            "Personal finance expenses and income notes with amounts, currencies, merchants, and dates (e.g. Lidl, Pingo Doce, MB WAY, Uber, Revolut)."
          );
        }

        const endpoint =
          provider === "groq"
            ? "https://api.groq.com/openai/v1/audio/transcriptions"
            : "https://api.openai.com/v1/audio/transcriptions";

        const res = await fetch(endpoint, {
          method: "POST",
          headers: { Authorization: `Bearer ${apiKey}` },
          body: formData,
        });

        if (res.ok) {
          const data = await res.json();
          const transcript = (data?.text || "").trim();
          return NextResponse.json({ transcript });
        }
        // If Whisper fails and no custom key locked us in, fall through to Gemini
        if (customKey) {
          const errText = await res.text();
          return NextResponse.json(
            { error: `Transcription failed (${res.status}): ${errText.slice(0, 160)}` },
            { status: res.status === 429 ? 429 : 500 }
          );
        }
      }
    }

    // 2. Gemini native multimodal audio transcription (auto-detects ALL languages & code-switching)
    const prompt =
      mode === "ingest"
        ? `Transcribe this voice recording verbatim in the exact language(s) spoken (Portuguese, English, Spanish, French, German, or mixed — NEVER translate).
The speaker is dictating personal finance transactions (expenses, income, merchant names, amounts, dates).
RULES:
- Preserve exact numbers, decimals, and currency symbols (e.g. "14,80€", "+20€", "42 euros").
- Keep brand/merchant names accurately spelled (e.g. Lidl, Pingo Doce, Continente, MB WAY, Revolut, Uber, Bolt, Spotify, Fnac, Repsol, Galp, Amazon).
- If the speaker dictates multiple separate transactions, put each transaction on its own line.
- Return ONLY the clean transcription text with no markdown, no quotes, and no extra commentary.
- If the audio is silent or unintelligible, return an empty string.`
        : `Transcribe this voice recording verbatim in the exact language(s) spoken (Portuguese, English, Spanish, French, German, or mixed — NEVER translate).
RULES:
- Preserve exact numbers, amounts, currencies, and brand/merchant names accurately.
- Return ONLY the clean transcription text with no markdown, no quotes, and no extra commentary.
- If the audio is silent or unintelligible, return an empty string.`;

    console.info(`[Voice Transcribe] ${cleanMime}, ${Math.round((audioBase64.length * 3) / 4)} bytes`, JSON.stringify(body.debug ?? "old-client").slice(0, 300));

    const transcript = await generateAIContent(prompt, {
      provider: "gemini",
      customKey: provider === "gemini" ? customKey : undefined,
      modelType: "flash",
      audioBase64,
      audioMimeType: cleanMime,
    });

    const cleaned = transcript
      .replace(/^["'`]+|["'`]+$/g, "")
      .replace(/^transcript:\s*/i, "")
      .trim();

    return NextResponse.json({ transcript: cleaned });
  } catch (error: any) {
    console.error("[Voice Transcribe] Error:", error);
    const isRateLimit =
      error?.status === 429 ||
      error?.message?.includes("429") ||
      error?.message?.includes("exhausted");

    if (isRateLimit) {
      return NextResponse.json(
        { error: "Voice transcription rate limit reached. Please try again in a moment." },
        { status: 429 }
      );
    }

    return NextResponse.json(
      { error: error?.message || "Failed to transcribe voice audio." },
      { status: 500 }
    );
  }
}
