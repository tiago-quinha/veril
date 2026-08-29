import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase-server'

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')
  const next = searchParams.get('next') ?? '/'
  const source = searchParams.get('source')

  if (code) {
    const supabase = await createClient()
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    
    if (!error) {
      // If triggered from Native Android Capacitor App, deep-link back into the APK
      if (source === 'capacitor') {
        const appReturnUrl = `com.legeros.app://auth/callback`
        const html = `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8">
    <title>Authenticating LEGER_OS...</title>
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
        background: rgba(24, 24, 27, 0.8);
        border: 1px solid #27272a;
        padding: 32px;
        max-width: 360px;
        width: 100%;
      }
      .title {
        font-size: 14px;
        font-family: monospace;
        letter-spacing: 0.15em;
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
        background: #10b981;
        color: #000;
        font-weight: bold;
        text-transform: uppercase;
        font-size: 11px;
        letter-spacing: 0.1em;
        padding: 10px 20px;
        text-decoration: none;
        font-family: monospace;
      }
    </style>
  </head>
  <body>
    <div class="card">
      <div class="title">Authentication Verified</div>
      <div class="desc">Returning to LEGER_OS Android App...</div>
      <a href="${appReturnUrl}" class="btn">Open LEGER_OS</a>
    </div>
    <script>
      // Immediately trigger Android custom scheme deep-link
      window.location.href = "${appReturnUrl}";
      // Fallback to web app after delay if app not opened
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
