import { cleanApiKey } from "@/lib/ai-access";
import { retryWaitMs } from "@/lib/ai-retry";
import { assertPublicUrl } from "@/lib/public-url";
import { GoogleGenerativeAI } from "@google/generative-ai";

export interface AIBridgeOptions {
  provider?: string;
  customKey?: string;
  jsonMode?: boolean;
  modelType?: "pro" | "flash";
  imageBase64?: string;
  imageMimeType?: string;
  audioBase64?: string;
  audioMimeType?: string;
  /** Someone is waiting for the answer: when every model is busy, keep trying for about a minute. */
  waitWhenBusy?: boolean;
}

// Robust JSON extraction helper to isolate JSON structures from markdown wrappers or conversational fluff
function extractJSON(str: string): string {
  const trimmed = str.trim();
  
  // Find the first occurrence of '{' (object) or '[' (array)
  const firstBrace = trimmed.indexOf('{');
  const firstBracket = trimmed.indexOf('[');
  let startIdx = -1;
  let endChar = '';

  if (firstBrace !== -1 && (firstBracket === -1 || firstBrace < firstBracket)) {
    startIdx = firstBrace;
    endChar = '}';
  } else if (firstBracket !== -1) {
    startIdx = firstBracket;
    endChar = ']';
  }

  if (startIdx !== -1) {
    const lastIdx = trimmed.lastIndexOf(endChar);
    if (lastIdx !== -1 && lastIdx > startIdx) {
      return trimmed.substring(startIdx, lastIdx + 1);
    }
  }
  
  // Fallback cleanup if structural markers are not cleanly matched
  return trimmed.replace(/```[a-zA-Z]*|```/g, "").trim();
}

function validateAndSanitizeOllamaEndpoint(endpointStr: string): string {
  let url: URL;
  try {
    url = new URL(endpointStr.startsWith("http://") || endpointStr.startsWith("https://") ? endpointStr : `http://${endpointStr}`);
  } catch {
    throw new Error("Invalid Ollama endpoint URL format.");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Ollama endpoint must use HTTP or HTTPS protocol.");
  }

  const hostname = url.hostname.toLowerCase().trim().replace(/^\[|\]$/g, "");

  // Block Cloud Provider Instance Metadata Service (IMDS), loopback & RFC1918 private networks
  const BLOCKED_HOSTS = [
    "169.254.169.254",
    "metadata.google.internal",
    "instance-data",
    "100.100.100.200",
    "169.254.170.2",
    "fd00:ec2::254",
    "localhost",
    "0.0.0.0",
    "::1",
    "::",
  ];

  if (
    BLOCKED_HOSTS.includes(hostname) ||
    hostname.endsWith(".metadata.google.internal") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname.includes("169.254.169.254")
  ) {
    throw new Error("Access to local or internal metadata addresses is forbidden.");
  }

  // Block IPv4 loopback (127.0.0.0/8), RFC1918 private ranges, CGNAT (100.64/10), link-local (169.254/16), multicast, and IPv6 ULA/link-local/IPv4-mapped
  if (
    /^127\./.test(hostname) ||
    /^10\./.test(hostname) ||
    /^192\.168\./.test(hostname) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(hostname) ||
    /^100\.(6[4-9]|[7-9]\d|1[0-1]\d|12[0-7])\./.test(hostname) ||
    /^169\.254\./.test(hostname) ||
    /^224\./.test(hostname) ||
    /^::ffff:/i.test(hostname) ||
    /^(fc|fd|fe80)/i.test(hostname)
  ) {
    throw new Error("Access to private, loopback, or link-local IP addresses is forbidden.");
  }

  return url.origin;
}

export async function generateAIContent(prompt: string, options: AIBridgeOptions = {}): Promise<string> {
  const provider = (options.provider || "gemini").toLowerCase();
  const customKey = cleanApiKey(options.customKey);
  // Quotes alone were sent as a key: refuse, rather than paying for it with ours
  if (options.customKey?.trim() && !customKey) throw new Error("The saved API key is empty. Check it in Settings.");
  let rawContent = "";

  // 1. GOOGLE GEMINI (Default & Free Tier Pro)
  if (provider === "gemini") {
    const cleanKey = (k: string) => k.replace(/^\ufeff/g, "").trim().replace(/^['"]|['"]$/g, "").trim();
    const cleanedCustomKey = cleanKey(customKey);
    const cleanedEnvKey = cleanKey(process.env.GOOGLE_GEMINI_API_KEY || "");
    // Security: when a user supplies a custom BYOK key, NEVER fall back to the host server key (prevents quota bypass)
    const keysToTry = cleanedCustomKey
      ? [cleanedCustomKey]
      : [cleanedEnvKey].filter(Boolean);

    if (keysToTry.length === 0) {
      throw new Error("Gemini API key is missing. Configure it in settings or .env");
    }

    const preferredModel = process.env.GEMINI_MODEL
      ? process.env.GEMINI_MODEL.trim()
      : options.modelType === "pro"
        ? "gemini-3-flash-preview"
        : "gemini-3-flash-preview";

    const candidateModels = Array.from(new Set([
      preferredModel,
      "gemini-3-flash-preview",
      "gemini-3.1-flash-lite",
      "gemini-2.5-flash",
      "gemini-3.5-flash-lite",
    ]));

    const MODEL_TIMEOUT_MS = 18000;
    let lastError: any = null;
    let success = false;

    let errors: string[] = [];
    const giveUpAt = Date.now() + 65_000;
    for (let round = 0; !success; round++) {
    if (round > 0) {
      const wait = options.waitWhenBusy ? retryWaitMs(errors, giveUpAt - Date.now()) : null;
      if (wait === null) break;
      // Spread out, or everyone who is waiting comes back in the same second
      await new Promise((resolve) => setTimeout(resolve, wait + Math.random() * 3000));
      errors = [];
    }
    for (const activeKey of keysToTry) {
      const genAI = new GoogleGenerativeAI(activeKey);
      for (const mName of candidateModels) {
        try {
          const model = genAI.getGenerativeModel({
            model: mName,
            generationConfig: options.jsonMode ? { responseMimeType: "application/json" } : undefined
          });

          const callPromise = options.audioBase64
            ? model.generateContent([
                prompt,
                {
                  inlineData: {
                    data: options.audioBase64,
                    mimeType: options.audioMimeType || "audio/webm"
                  }
                }
              ])
            : options.imageBase64
              ? model.generateContent([
                  prompt,
                  {
                    inlineData: {
                      data: options.imageBase64,
                      mimeType: options.imageMimeType || "image/jpeg"
                    }
                  }
                ])
              : model.generateContent(prompt);

          const result = await Promise.race([
            callPromise,
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error(`Gemini model ${mName} timed out after ${MODEL_TIMEOUT_MS / 1000}s`)), MODEL_TIMEOUT_MS)
            ),
          ]);

          const response = await result.response;
          rawContent = response.text();
          success = true;
          break;
        } catch (err: any) {
          lastError = err;
          errors.push(String(err?.message || err));
          console.warn(`Gemini model ${mName} failed, trying fallback...`, err?.message || err);
        }
      }
      if (success) break;
    }
    }

    if (!success) {
      throw lastError || new Error("Failed to generate content with Gemini API.");
    }
  }

  // 2. OPENAI (GPT-4o / GPT-4o-mini)
  else if (provider === "openai") {
    const apiKey = customKey || process.env.OPENAI_API_KEY || "";
    if (!apiKey) {
      throw new Error("OpenAI API key is required when using the OpenAI provider.");
    }
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        messages: [{ role: "user", content: prompt }],
        response_format: options.jsonMode ? { type: "json_object" } : undefined,
        temperature: 0.2
      })
    });
    if (!res.ok) {
      const err = await res.text();
      throw new Error(`OpenAI API error: ${res.status} ${err}`);
    }
    const data = await res.json();
    rawContent = data.choices?.[0]?.message?.content || "";
  }

  // 3. GROQ (Llama 3.3 70B Fast)
  else if (provider === "groq") {
    const apiKey = customKey || process.env.GROQ_API_KEY || "";
    if (!apiKey) {
      throw new Error("Groq API key is required when using the Groq provider.");
    }
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: "llama-3.3-70b-versatile",
        messages: [{ role: "user", content: prompt }],
        temperature: 0.2
      })
    });
    if (!res.ok) {
      const err = await res.text();
      throw new Error(`Groq API error: ${res.status} ${err}`);
    }
    const data = await res.json();
    rawContent = data.choices?.[0]?.message?.content || "";
  }

  // 4. OLLAMA (Local Server / Self-Hosted LLM)
  else if (provider === "ollama") {
    const rawEndpoint = customKey || "http://localhost:11434";
    const safeEndpoint = validateAndSanitizeOllamaEndpoint(rawEndpoint);
    await assertPublicUrl(safeEndpoint);
    const res = await fetch(`${safeEndpoint}/api/generate`, {
      method: "POST",
      // A redirect could point back inside the network
      redirect: "error",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "llama3.1",
        prompt: prompt,
        stream: false,
        format: options.jsonMode ? "json" : undefined
      })
    });
    if (!res.ok) {
      // The reply body is not passed on: the endpoint is whatever the person typed
      throw new Error(`Ollama server error: ${res.status}`);
    }
    const data = await res.json();
    rawContent = data.response || "";
  }

  else {
    throw new Error(`Unsupported AI provider: ${provider}`);
  }

  // Apply robust post-processing JSON cleaning if jsonMode is requested
  return options.jsonMode ? extractJSON(rawContent) : rawContent.trim();
}
