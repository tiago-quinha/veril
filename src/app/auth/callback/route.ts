import { NextRequest, NextResponse } from 'next/server'
import { NATIVE_APP_ID } from "@/lib/native-app"
import { createServerClient } from '@supabase/ssr'

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')
  const rawNext = searchParams.get('next') ?? '/'
  const next = /^\/(?!\/|\\)[a-zA-Z0-9/_?=&.-]*$/.test(rawNext) ? rawNext : '/'
  const source = searchParams.get('source')
  const oauthError = searchParams.get('error_description') || searchParams.get('error')

  // Resolve real public origin behind Vercel / reverse proxies
  const forwardedHost = request.headers.get('x-forwarded-host')
  const rawProto = request.headers.get('x-forwarded-proto')
  const forwardedProto = rawProto === 'http' ? 'http' : 'https'
  const isLocal = origin.includes('localhost') || origin.includes('127.0.0.1')
  const redirectOrigin = !isLocal && forwardedHost ? `${forwardedProto}://${forwardedHost}` : origin

  if (oauthError) {
    console.error('[Auth Callback] Provider returned error:', oauthError)
    return NextResponse.redirect(
      `${redirectOrigin}/login?error=${encodeURIComponent(oauthError)}`
    )
  }

  if (code) {
    // Native Android/iOS Capacitor App via Chrome Custom Tab:
    // The PKCE code_verifier cookie lives inside the Capacitor WebView, NOT Chrome Custom Tab.
    // Hand the authorization ?code= directly back to the native app via deep link so the WebView
    // exchanges it with its own PKCE verifier cookie in SystemContext.tsx.
    if (source === 'capacitor') {
      const appReturnUrl = `${NATIVE_APP_ID}://auth/callback?code=${encodeURIComponent(code)}`
      const safeFallbackUrl = `${redirectOrigin}${next}`
      const html = `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8">
    <title>Authenticating Veril...</title>
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <style>
      body {
        background-color: #09090b;
        color: #f4f4f5;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
        display: flex;
        align-items: center;
        justify-content: center;
        min-height: 100vh;
        margin: 0;
        padding: 20px;
        box-sizing: border-box;
      }
      .card {
        text-align: center;
        background: #101015;
        border: 1px solid rgba(255,255,255,0.12);
        border-radius: 16px;
        padding: 32px;
        max-width: 360px;
        width: 100%;
        box-shadow: 0 24px 64px rgba(0,0,0,0.75);
      }
      .title {
        font-size: 13px;
        font-family: system-ui, sans-serif;
        letter-spacing: 0.16em;
        text-transform: uppercase;
        margin-bottom: 8px;
        font-weight: bold;
      }
      .desc {
        font-size: 11px;
        color: #a1a1aa;
        font-family: system-ui, sans-serif;
        margin-bottom: 24px;
      }
      .btn {
        display: inline-block;
        background: #f4f4f5;
        color: #09090b;
        font-weight: bold;
        text-transform: uppercase;
        font-size: 11px;
        letter-spacing: 0.1em;
        padding: 12px 22px;
        border-radius: 8px;
        text-decoration: none;
        font-family: system-ui, sans-serif;
      }
    </style>
  </head>
  <body>
    <div class="card">
      <div class="title">Authentication Verified</div>
      <div class="desc">Returning to Veril App...</div>
      <a href="${appReturnUrl}" class="btn">Open Veril</a>
    </div>
    <script>
      window.location.href = ${JSON.stringify(appReturnUrl).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')};
      setTimeout(function() {
        window.location.href = ${JSON.stringify(safeFallbackUrl).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')};
      }, 3000);
    </script>
  </body>
</html>`
      return new Response(html, {
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      })
    }

    // Standard Web OAuth flow:
    // Bind Set-Cookie directly to the redirect response so session cookies are never dropped.
    const redirectResponse = NextResponse.redirect(`${redirectOrigin}${next}`)
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
      {
        cookies: {
          getAll() {
            return request.cookies.getAll()
          },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value, options }) => {
              redirectResponse.cookies.set(name, value, options)
            })
          },
        },
      }
    )

    const { error } = await supabase.auth.exchangeCodeForSession(code)

    if (!error) {
      return redirectResponse
    }

    console.error('[Auth Callback] exchangeCodeForSession failed:', error.message)
    return NextResponse.redirect(
      `${redirectOrigin}/login?error=${encodeURIComponent(error.message || 'Verification failed or link expired')}`
    )
  }

  return NextResponse.redirect(
    `${redirectOrigin}/login?error=${encodeURIComponent('Missing authorization code. Please try signing in again.')}`
  )
}
