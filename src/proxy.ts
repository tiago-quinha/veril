import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"
import { createServerClient, type CookieOptions } from "@supabase/ssr"
import { DEMO_BLOCKED_MESSAGE, isDemoUser } from "@/lib/demo"

// Demo accounts must not spend money or send anything. AI and voice are refused in server-auth.
const DEMO_BLOCKED_API = /^\/api\/(stripe\/(?!webhook)|user\/(subscription|sync-token)|feedback|push\/subscribe)/

// In-memory sliding window rate limiter
interface RateLimitEntry {
  count: number
  resetTime: number
}

const rateLimitStore = new Map<string, RateLimitEntry>()

// Periodic cleanup of expired rate limit entries every 2 minutes
if (typeof setInterval !== "undefined") {
  setInterval(() => {
    const now = Date.now()
    for (const [key, entry] of rateLimitStore.entries()) {
      if (now > entry.resetTime) {
        rateLimitStore.delete(key)
      }
    }
  }, 2 * 60 * 1000)
}

function checkRateLimit(key: string, limit: number, windowMs: number): { allowed: boolean; remaining: number; resetInSec: number } {
  const now = Date.now()
  const entry = rateLimitStore.get(key)

  if (!entry || now > entry.resetTime) {
    rateLimitStore.set(key, { count: 1, resetTime: now + windowMs })
    return { allowed: true, remaining: limit - 1, resetInSec: Math.ceil(windowMs / 1000) }
  }

  if (entry.count >= limit) {
    const resetInSec = Math.max(1, Math.ceil((entry.resetTime - now) / 1000))
    return { allowed: false, remaining: 0, resetInSec }
  }

  entry.count += 1
  const resetInSec = Math.max(1, Math.ceil((entry.resetTime - now) / 1000))
  return { allowed: true, remaining: limit - entry.count, resetInSec }
}

export async function proxy(request: NextRequest) {
  // The Android app's background requests carry no cookies. It calls
  // /d/<device token>/api/..., and the token is handed to the route as a header.
  const device = request.nextUrl.pathname.match(/^\/d\/([a-f0-9]{32})(\/api\/.+)$/)
  const pathname = device ? device[2] : request.nextUrl.pathname

  // 1. Skip static assets, SEO crawlers (sitemap/robots/llms), images, downloads, and internal Next.js requests
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/static") ||
    pathname.startsWith("/downloads") ||
    pathname === "/favicon.ico" ||
    pathname === "/icon.svg" ||
    pathname === "/robots.txt" ||
    pathname === "/sitemap.xml" ||
    pathname === "/llms.txt" ||
    /\.(?:svg|png|jpg|jpeg|gif|webp|ico|apk|txt|json|xml|js|css|map|woff2?)$/i.test(pathname)
  ) {
    return NextResponse.next()
  }

  // Extract client IP identifier
  const forwardedFor = request.headers.get("x-forwarded-for")
  const realIp = request.headers.get("x-real-ip")
  const ip = forwardedFor ? forwardedFor.split(",")[0].trim() : realIp || "127.0.0.1"

  // 2. Auth Route Protection (Brute Force / Credential Stuffing Shield)
  if (pathname === "/login" || pathname === "/signup") {
    // Only rate-limit POST actions (login/signup submissions)
    if (request.method === "POST") {
      const { allowed, resetInSec } = checkRateLimit(`auth:${ip}`, 15, 60 * 1000) // 15 req/min
      if (!allowed) {
        return new NextResponse(
          JSON.stringify({
            error: "Too many authentication attempts. Please cooldown and try again shortly.",
            code: "RATE_LIMITED",
            retryAfter: resetInSec,
          }),
          {
            status: 429,
            headers: {
              "Content-Type": "application/json",
              "Retry-After": String(resetInSec),
              "X-RateLimit-Limit": "15",
              "X-RateLimit-Remaining": "0",
            },
          }
        )
      }
    }
  }

  // A real visitor starts one demo; this only slows down scripts.
  if (pathname === "/api/demo/start" && !checkRateLimit(`demo:${ip}`, 20, 60 * 60 * 1000).allowed) {
    return NextResponse.json({ error: "Too many demo sessions. Please try again later." }, { status: 429 })
  }

  // 3. Webhook & Device Ingestion Throttling
  if (pathname.startsWith("/api/transactions/device-push") || pathname.startsWith("/api/transactions/mobile-sync")) {
    const authHeader = request.headers.get("authorization") || request.nextUrl.searchParams.get("userId") || ip
    const key = `webhook:${authHeader}`
    const { allowed, resetInSec } = checkRateLimit(key, 60, 60 * 1000) // 60 req/min

    if (!allowed) {
      return new NextResponse(
        JSON.stringify({
          error: "Webhook transaction ingestion rate limit exceeded. Please throttle device sync frequency.",
          code: "RATE_LIMITED",
          retryAfter: resetInSec,
        }),
        {
          status: 429,
          headers: {
            "Content-Type": "application/json",
            "Retry-After": String(resetInSec),
            "X-RateLimit-Limit": "60",
            "X-RateLimit-Remaining": "0",
          },
        }
      )
    }
  }

  // 4. General Public API Rate Limiting
  if (pathname.startsWith("/api/")) {
    const { allowed, resetInSec } = checkRateLimit(`api:${ip}`, 120, 60 * 1000) // 120 req/min
    if (!allowed) {
      return new NextResponse(
        JSON.stringify({
          error: "API rate limit exceeded. Please wait a moment before sending more requests.",
          code: "RATE_LIMITED",
          retryAfter: resetInSec,
        }),
        {
          status: 429,
          headers: {
            "Content-Type": "application/json",
            "Retry-After": String(resetInSec),
            "X-RateLimit-Limit": "120",
            "X-RateLimit-Remaining": "0",
          },
        }
      )
    }

    if (DEMO_BLOCKED_API.test(pathname)) {
      const supabase = createServerClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
        { cookies: { getAll: () => request.cookies.getAll(), setAll: () => {} } }
      )
      const bearer = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1]
      // The route may use either the header or the cookie, so a demo in any of them is refused
      const found = await Promise.all([supabase.auth.getUser(), ...(bearer ? [supabase.auth.getUser(bearer)] : [])])
      if (found.some(({ data }) => isDemoUser(data?.user))) {
        return NextResponse.json({ error: DEMO_BLOCKED_MESSAGE }, { status: 403 })
      }
    }

    // API routes authenticate themselves via cookies/Bearer tokens.
    // Skipping proxy-level supabase.auth.getUser() here prevents concurrent
    // refresh-token storms when multiple API calls fire in parallel on page load.
    let apiResponse = NextResponse.next()
    if (device) {
      const url = request.nextUrl.clone()
      url.pathname = pathname
      const headers = new Headers(request.headers)
      headers.set("x-device-secret", device[1])
      apiResponse = NextResponse.rewrite(url, { request: { headers } })
    }
    apiResponse.headers.set("X-Frame-Options", "DENY")
    apiResponse.headers.set("X-Content-Type-Options", "nosniff")
    apiResponse.headers.set("Referrer-Policy", "strict-origin-when-cross-origin")
    return apiResponse
  }

  // 4.5. OAuth Site-URL Fallback Rescue:
  // If Supabase redirects an OAuth ?code= to "/" (e.g. when a Redirect URL isn't matched),
  // forward cleanly to /auth/callback instead of dropping the code on a /login redirect.
  if (pathname === "/" && request.nextUrl.searchParams.has("code")) {
    const callbackUrl = new URL("/auth/callback", request.url)
    request.nextUrl.searchParams.forEach((value, key) => {
      callbackUrl.searchParams.set(key, value)
    })
    return NextResponse.redirect(callbackUrl)
  }

  // 5. Supabase SSR Session Refresh & Cookie Propagation
  let response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  })

  let user = null
  let authLookupFailed = false

  try {
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
      {
        cookies: {
          getAll() {
            return request.cookies.getAll()
          },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value }) =>
              request.cookies.set(name, value)
            )
            response = NextResponse.next({
              request,
            })
            cookiesToSet.forEach(({ name, value, options }) =>
              response.cookies.set(name, value, options)
            )
          },
        },
      }
    )

    // Calling getUser refreshes the session token if needed and updates response cookies
    const { data, error } = await supabase.auth.getUser()
    user = data?.user || null
    if (error && error.name === "AuthRetryableFetchError") {
      authLookupFailed = true
    }
  } catch (err) {
    // Transient network failure reaching Supabase Auth — do not force logout if auth cookies exist
    authLookupFailed = true
  }

  // 6. Route Authentication Guard
  const isPublicRoute = 
    pathname === "/about" ||
    pathname === "/login" ||
    pathname === "/signup" ||
    pathname.startsWith("/auth") ||
    pathname.startsWith("/terms") ||
    pathname.startsWith("/privacy") ||
    pathname.startsWith("/shortcuts") ||
    pathname.startsWith("/api")

  const hasSupabaseAuthCookie = request.cookies.getAll().some(
    (c) => c.name.startsWith("sb-") && c.name.includes("auth-token")
  )

  // Redirect unauthenticated visitors attempting to access protected pages to /login
  // (Skip redirect if Supabase Auth had a transient network error while auth cookies are present)
  if (!user && !isPublicRoute && !(authLookupFailed && hasSupabaseAuthCookie)) {
    const redirectUrl = new URL("/login", request.url)
    if (pathname !== "/") {
      redirectUrl.searchParams.set("redirectTo", pathname)
    }
    return NextResponse.redirect(redirectUrl)
  }

  // Redirect authenticated users away from /login or /signup to dashboard, preserving refreshed cookies
  if (user && (pathname === "/login" || pathname === "/signup")) {
    const dashRedirect = NextResponse.redirect(new URL("/", request.url))
    response.cookies.getAll().forEach((cookie) => {
      dashRedirect.cookies.set(cookie)
    })
    return dashRedirect
  }

  // Add standard security headers
  response.headers.set("X-Frame-Options", "DENY")
  response.headers.set("X-Content-Type-Options", "nosniff")
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin")

  return response
}

export default proxy

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon.svg).*)",
  ],
}

