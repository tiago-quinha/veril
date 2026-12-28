import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase-server'

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')
  const next = searchParams.get('next') ?? '/'
  const source = searchParams.get('source')

  if (code) {
    const supabase = await createClient()
    const { data, error } = await supabase.auth.exchangeCodeForSession(code)
    
    if (!error) {
      // If triggered from Native Android/iOS Capacitor App via Chrome Custom Tab,
      // hand off session tokens cleanly via URL hash fragment (#) — fragments are never sent to servers or HTTP logs.
      if (source === 'capacitor') {
        const accessToken = data?.session?.access_token || ''
        const refreshToken = data?.session?.refresh_token || ''
        const hashParams = accessToken && refreshToken
          ? `#access_token=${encodeURIComponent(accessToken)}&refresh_token=${encodeURIComponent(refreshToken)}`
          : ''
        const appReturnUrl = `com.legeros.app://auth/callback${hashParams}`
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
        font-family: monospace;
        letter-spacing: 0.16em;
        text-transform: uppercase;
        margin-bottom: 8px;
        font-weight: bold;
      }
      .desc {
        font-size: 11px;
        color: #a1a1aa;
        font-family: monospace;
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
        font-family: monospace;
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
      window.location.href = "${appReturnUrl}";
      setTimeout(function() {
        window.location.href = "${origin}${next}";
      }, 2500);
    </script>
  </body>
</html>`
        return new Response(html, {
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        })
      }

      return NextResponse.redirect(`${origin}${next}`)
    }
  }

  // Return the user to login with an error message if verification fails
  return NextResponse.redirect(`${origin}/login?error=Verification failed or link expired`)
}
