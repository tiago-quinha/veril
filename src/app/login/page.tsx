"use client"

import React, { useState, useEffect } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { supabase } from "@/lib/supabase"
import { createClient } from "@supabase/supabase-js"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Landmark, Lock, User, Mail, ArrowRight, ArrowLeft, ShieldCheck, EyeOff, Smartphone, Play } from "lucide-react"
import { toast } from "sonner"
import Link from "next/link"
import { AuthShowcase } from "@/components/AuthShowcase"
import { VerilLogo } from "@/components/VerilLogo"
import { CurrencyFigure } from "@/components/ui/currency-figure"
import { Capacitor } from "@capacitor/core"
import { trackJourneyEvent } from "@/components/VercelAnalyticsTracker"
import { t as tr } from "@/lib/i18n"

const POP_CULTURE_CHARACTERS = [
  { name: "Joseph Cooper", email: "cooper@endurance.space" },
  { name: "Dovahkiin", email: "dragonborn@whiterun.nord" },
  { name: "TARS (Honesty: 90%)", email: "tars@gargantua.ai" },
  { name: "Geralt of Rivia", email: "geralt@kaer-morhen.witcher" },
  { name: "Arthur Morgan", email: "arthur@van-der-linde.gang" },
  { name: "Master Chief", email: "john-117@unsc.fleet" },
  { name: "Neo", email: "thomas.anderson@zion.matrix" },
  { name: "Kratos", email: "ghost.of.sparta@midgard.realm" },
  { name: "Jarl Balgruuf", email: "balgruuf@dragonsreach.gov" },
  { name: "Gandalf the Grey", email: "mithrandir@middle-earth.org" },
  { name: "Johnny Silverhand", email: "samurai@nightcity.io" },
  { name: "Commander Shepard", email: "shepard@normandy.alliance" },
  { name: "Joel Miller", email: "joel@fireflies.outpost" },
  { name: "Ellie Williams", email: "ellie@jackson.safe" },
  { name: "Gordon Freeman", email: "freeman@blackmesa.gov" },
  { name: "Solid Snake", email: "snake@foxhound.unit" },
  { name: "Ezio Auditore", email: "ezio@assassini.firenze" },
  { name: "Maximus Meridius", email: "maximus@rome.gladiator" },
  { name: "Marty McFly", email: "marty@hillvalley.1985" },
  { name: "Bruce Wayne", email: "bruce@wayne-enterprises.com" },
  { name: "Dom Cobb", email: "cobb@inception.extract" },
  { name: "Paarthurnax", email: "paarthurnax@monahven.sky" },
  { name: "John Marston", email: "marston@beechers-hope.rdr" },
  { name: "Dr. Amelia Brand", email: "brand@edmunds-planet.org" },
  { name: "Rick Deckard", email: "deckard@lapd.bladerunner" },
  { name: "Officer K", email: "kd6-3.7@wallace-corp.ai" },
  { name: "Tyler Durden", email: "tyler@paper-street.soap" },
  { name: "Morpheus", email: "morpheus@nebuchadnezzar.ship" },
  { name: "Han Solo", email: "solo@millennium-falcon.hyper" },
  { name: "Obi-Wan Kenobi", email: "kenobi@jedi-high-council.rep" },
  { name: "Luke Skywalker", email: "skywalker@tatooine.moisture" },
  { name: "Ranni the Witch", email: "ranni@carian-manor.moon" },
  { name: "Courier Six", email: "courier@mojave-express.vegas" },
  { name: "Vault Dweller", email: "dweller@vault-101.overseer" },
  { name: "Booker DeWitt", email: "dewitt@columbia.sky" },
  { name: "Andrew Ryan", email: "ryan@rapture.underwater" },
  { name: "Yennefer of Vengerberg", email: "yennefer@vengerberg.lodge" },
  { name: "Ciri of Cintra", email: "zireael@elder-blood.world" },
  { name: "Jules Winnfield", email: "jules@bad-mother.diner" },
  { name: "Vincent Vega", email: "vincent@marcellus-wallace.la" },
  { name: "Aragorn Elessar", email: "strider@gondor.king" },
  { name: "Legolas Greenleaf", email: "legolas@woodland.realm" },
  { name: "Frodo Baggins", email: "frodo@shire.bag-end" },
  { name: "Doc Emmett Brown", email: "doc.brown@flux-capacitor.time" },
  { name: "Tony Stark", email: "stark@avengers.tower" },
  { name: "Big Boss", email: "boss@msf.outer-heaven" },
  { name: "Murph Cooper", email: "murph@quantum-gravity.nasa" },
  { name: "M'aiq the Liar", email: "maiq@tells-the-truth.tamriel" },
  { name: "Isaac Clarke", email: "clarke@usg-ishimura.cec" },
  { name: "Trevor Philips", email: "trevor@industries.blaine" }
]

function getWavePath(y: number, variant: 0 | 1 | 2) {
  if (variant === 1) {
    return `M-350,${y + 15} C-100,${y - 20} 150,${y + 25} 450,${y + 55} C700,${y + 45} 900,${y - 20} 1150,${y - 55} C1350,${y - 45} 1500,${y - 10} 1750,${y + 25} C1950,${y + 15} 2100,${y} 2270,${y - 15}`
  }
  if (variant === 2) {
    return `M-350,${y - 10} C-100,${y + 30} 150,${y - 30} 450,${y + 20} C700,${y - 15} 900,${y - 50} 1150,${y - 20} C1350,${y + 25} 1500,${y + 40} 1750,${y - 20} C1950,${y - 30} 2100,${y} 2270,${y + 25}`
  }
  return `M-350,${y - 20} C-100,${y - 45} 150,${y + 50} 450,${y + 40} C700,${y + 30} 900,${y - 45} 1150,${y - 40} C1350,${y - 35} 1500,${y + 15} 1750,${y} C1950,${y - 25} 2100,${y - 5} 2270,${y + 10}`
}

function GoogleIcon() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
      />
    </svg>
  )
}

const KNOWN_VISITOR = "veril_known_visitor"

export default function LoginPage() {
  const [isSignUp, setIsSignUp] = useState(false)
  // Someone new needs to know what this is before a form asks for a password
  const [isWelcome, setIsWelcome] = useState(true)
  const openForm = (signUp: boolean) => {
    setIsSignUp(signUp)
    setIsWelcome(false)
  }
  
  // Login Form State
  const [loginEmail, setLoginEmail] = useState("")
  const [loginPassword, setLoginPassword] = useState("")
  
  // Sign Up Form State
  const [signUpName, setSignUpName] = useState("")
  const [signUpEmail, setSignUpEmail] = useState("")
  const [signUpPassword, setSignUpPassword] = useState("")

  // Typewriter Placeholder Effect for 50 Pop-Culture Legends (Synchronized Name + Email)
  const [charIndex, setCharIndex] = useState(() => Math.floor(Math.random() * POP_CULTURE_CHARACTERS.length))
  const [nameText, setNameText] = useState("")
  const [emailText, setEmailText] = useState("")
  const [isDeleting, setIsDeleting] = useState(false)

  useEffect(() => {
    const currentCharacter = POP_CULTURE_CHARACTERS[charIndex]
    const targetName = currentCharacter.name
    const targetEmail = currentCharacter.email

    const speed = isDeleting ? 28 : 60
    const timer = setTimeout(() => {
      if (!isDeleting) {
        const isNameDone = nameText.length >= targetName.length
        const isEmailDone = emailText.length >= targetEmail.length

        if (!isNameDone || !isEmailDone) {
          if (!isNameDone) setNameText(targetName.slice(0, nameText.length + 1))
          if (!isEmailDone) setEmailText(targetEmail.slice(0, emailText.length + 1))
        } else {
          setTimeout(() => setIsDeleting(true), 2400)
        }
      } else {
        const isNameEmpty = nameText.length === 0
        const isEmailEmpty = emailText.length === 0

        if (!isNameEmpty || !isEmailEmpty) {
          if (!isNameEmpty) setNameText(targetName.slice(0, nameText.length - 1))
          if (!isEmailEmpty) setEmailText(targetEmail.slice(0, emailText.length - 1))
        } else {
          setIsDeleting(false)
          // Pick a random next character that is distinct from the current one
          setCharIndex((prev) => {
            let next
            do {
              next = Math.floor(Math.random() * POP_CULTURE_CHARACTERS.length)
            } while (next === prev && POP_CULTURE_CHARACTERS.length > 1)
            return next
          })
        }
      }
    }, speed)

    return () => clearTimeout(timer)
  }, [nameText, emailText, isDeleting, charIndex])

  const [isLoading, setIsLoading] = useState(false)
  const [isGoogleLoading, setIsGoogleLoading] = useState(false)
  const [authError, setAuthError] = useState<string | null>(null)
  const router = useRouter()

  const [isDemoStarting, setIsDemoStarting] = useState(false)

  const startDemo = async () => {
    setIsDemoStarting(true)
    try {
      const res = await fetch("/api/demo/start", { method: "POST" })
      if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.error || "Could not start the demo.")
      trackJourneyEvent("demo_start")
      // Full load so the server and the browser both pick up the new session.
      window.location.href = "/"
    } catch (err: any) {
      toast.error(tr(err?.message) || tr("Could not start the demo."))
      setIsDemoStarting(false)
    }
  }

  // Shareable links: /login?demo=1 opens the demo, /login?signup=1 opens the sign-up form
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (params.get("signup") === "1") openForm(true)
    else if (localStorage.getItem(KNOWN_VISITOR) || params.get("error") || params.get("error_description")) openForm(false)
    if (params.get("demo") === "1") {
      window.history.replaceState({}, "", window.location.pathname)
      startDemo()
    }
  }, [])

  // Surface OAuth / callback errors passed via ?error= or ?error_description=
  useEffect(() => {
    if (typeof window === "undefined") return
    const params = new URLSearchParams(window.location.search)
    const errMsg = params.get("error_description") || params.get("error")
    if (errMsg) {
      setAuthError(errMsg)
      toast.error(errMsg)
      // Clean error param from URL so refreshes don't re-toast
      params.delete("error")
      params.delete("error_description")
      const remaining = params.toString()
      const cleanUrl = remaining ? `${window.location.pathname}?${remaining}` : window.location.pathname
      window.history.replaceState({}, "", cleanUrl)
    }
  }, [])

  const handleGoogleAuth = async () => {
    setIsGoogleLoading(true)
    localStorage.setItem(KNOWN_VISITOR, "1")
    try {
      const origin = typeof window !== "undefined" ? window.location.origin : "https://getveril.vercel.app"
      const isNative = typeof window !== "undefined" && Capacitor.isNativePlatform()

      if (isNative) {
        // Android/iOS APK: Google blocks OAuth inside embedded WebViews (403 disallowed_useragent).
        // Open OAuth in a real Chrome Custom Tab / ASWebAuthenticationSession via @capacitor/browser.
        const redirectUrl = `${origin}/auth/callback?source=capacitor`
        const { data, error } = await supabase.auth.signInWithOAuth({
          provider: "google",
          options: {
            redirectTo: redirectUrl,
            skipBrowserRedirect: true,
          },
        })
        if (error) throw error
        if (!data?.url) throw new Error("Failed to generate Google OAuth URL")

        const { Browser } = await import("@capacitor/browser")
        const finishedListener = await Browser.addListener("browserFinished", () => {
          setIsGoogleLoading(false)
          finishedListener.remove().catch(() => {})
        })
        await Browser.open({ url: data.url, presentationStyle: "popover" })
        return
      }

      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${origin}/auth/callback`,
        },
      })
      if (error) throw error
    } catch (error: any) {
      toast.error(tr(error.message) || tr("Failed to initialize Google Sign-In"))
      setIsGoogleLoading(false)
    }
  }

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsLoading(true)
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: loginEmail,
        password: loginPassword,
      })
      if (error) throw error
      localStorage.setItem(KNOWN_VISITOR, "1")
      toast.success(tr("Welcome back to Veril"))
      window.location.href = '/'
    } catch (error: any) {
      toast.error(tr(error.message) || tr("Invalid credentials"))
    } finally {
      setIsLoading(false)
    }
  }

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsLoading(true)
    try {
      const { error } = await supabase.auth.signUp({
        email: signUpEmail,
        password: signUpPassword,
        options: {
          emailRedirectTo: `${window.location.origin}/`,
          data: {
            full_name: signUpName
          }
        }
      })
      if (error) throw error
      localStorage.setItem(KNOWN_VISITOR, "1")
      toast.success(tr("Account created! Welcome to Veril"))
      window.location.href = '/'
    } catch (error: any) {
      toast.error(tr(error.message) || tr("Failed to create account"))
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <main 
      className="min-h-[100dvh] lg:h-screen lg:max-h-screen w-full grid grid-cols-1 lg:grid-cols-12 bg-[#050507] relative overflow-x-hidden lg:overflow-hidden select-none"
    >
      {/* Nano Banana Obsidian Studio Plates — Zero-CPU 120fps Desktop + Mobile Backgrounds */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-0">
        <img
          src="/images/login_bg_mobile.jpg"
          alt=""
          aria-hidden="true"
          className="lg:hidden w-full h-full object-cover object-center opacity-95"
        />
        <img
          src="/images/login_bg_desktop.jpg"
          alt=""
          aria-hidden="true"
          className="hidden lg:block w-full h-full object-cover object-center opacity-95"
        />
      </div>

      {/* Left Side: Auth Form (Transparent on mobile so full PC wave + perspective grid shines through!) */}
      <div className="lg:col-span-5 flex items-center justify-center p-4 sm:p-6 lg:p-6 xl:p-8 min-h-[100dvh] lg:min-h-0 lg:h-full overflow-y-auto lg:overflow-hidden relative z-10 lg:border-r border-white/[0.08] bg-transparent lg:bg-[#07070a]/80 lg:shadow-[15px_0_40px_rgba(0,0,0,0.45)]">
        {/* Crisp Edge Highlight */}
        <div className="hidden lg:block absolute inset-y-0 right-0 w-[1px] bg-gradient-to-b from-white/15 via-emerald-500/20 to-transparent pointer-events-none" />

        <div className="w-full max-w-sm xl:max-w-md space-y-5 my-auto py-3 relative z-10">
          {/* Logo & Brand Eyebrow */}
          <div className="flex flex-col items-center text-center space-y-2.5">
            <VerilLogo size={48} variant="blade" className="shadow-2xl transition-transform hover:scale-105 duration-300" />
            <div className="space-y-1">
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-[0.18em] uppercase leading-none text-foreground flex items-baseline justify-center">
                <span>{tr("VERIL")}</span>
              </h1>
              {!isWelcome && <p className="text-[9px] sm:text-[10px] font-mono text-muted-foreground uppercase tracking-[0.22em] font-medium">{tr("Zero Bank Passwords · Payday-Cycle Finance")}</p>}
            </div>
          </div>

          {isWelcome && (
            <div className="space-y-5">
              <div className="text-center space-y-3">
                <h2 className="text-[clamp(1.75rem,8vw,2.4rem)] font-extrabold tracking-tighter leading-[1.02] text-foreground text-balance">{tr("Know what you can spend today.")}</h2>
                <p className="text-sm text-muted-foreground leading-relaxed text-pretty">{tr("Veril does the maths from one payday to the next and gives you one number a day. It never asks for your bank password.")}</p>
              </div>

              <div className="rounded-2xl border border-white/[0.12] bg-[#101015] p-5 space-y-3 shadow-[0_24px_64px_rgba(0,0,0,0.6)]">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>{tr("You can spend today")}</span>
                  <span>{tr("Example")}</span>
                </div>
                <CurrencyFigure amount={35.93} symbol="€" size="xl" />
                <div className="h-1 rounded-full bg-white/[0.08] overflow-hidden">
                  <div className="h-full w-[60%] rounded-full bg-foreground" />
                </div>
                <p className="text-xs text-muted-foreground">{tr("12 days until payday. Rent and subscriptions already set aside.")}</p>
              </div>

              <div className="space-y-2.5">
                <Button
                  type="button"
                  onClick={startDemo}
                  disabled={isDemoStarting}
                  className="w-full h-12 rounded-xl bg-foreground text-background hover:bg-foreground/90 text-sm font-bold cursor-pointer gap-2"
                >
                  <Play className="h-4 w-4" />
                  {isDemoStarting ? tr("Preparing demo...") : tr("Try without account")}
                </Button>
                <Button
                  type="button"
                  onClick={() => openForm(true)}
                  className="w-full h-12 rounded-xl bg-[#101015] hover:bg-white/[0.08] border border-white/[0.16] text-foreground text-sm font-bold cursor-pointer"
                >
                  {tr("Create Free Account")}
                </Button>
                <p className="text-center text-sm text-muted-foreground pt-1">
                  {tr("Already have an account?")}{" "}
                  <button type="button" onClick={() => openForm(false)} className="font-bold text-foreground underline underline-offset-4 cursor-pointer py-2">{tr("Sign In")}</button>
                </p>
              </div>
            </div>
          )}

          {/* Single Solid Machined Card with Smooth Inner Morph (Zero Invisible Flash, Zero 3D Blur) */}
          <div className={isWelcome ? "hidden" : "relative w-full"}>
            <Card className="rounded-2xl border border-white/[0.12] bg-[#101015] shadow-[0_24px_64px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.08)] p-0 gap-0 flex flex-col justify-between overflow-hidden">
              <div className="h-11 border-b border-white/[0.08] px-5 flex items-center justify-between m-0 shrink-0 select-none bg-white/[0.02] overflow-hidden">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.span
                    key={isSignUp ? "hdr-signup" : "hdr-signin"}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                    className="text-[11px] font-mono font-bold uppercase tracking-wider text-foreground"
                  >
                    {isSignUp ? tr("Create Free Account") : tr("Welcome Back")}
                  </motion.span>
                </AnimatePresence>
              </div>

              <CardContent className="px-5 py-5 flex flex-col justify-center gap-0">
                {authError && (
                  <div className="mb-3.5 rounded-[8px] border border-red-500/30 bg-red-500/10 px-3 py-2 text-[11px] font-mono text-red-400">
                    {authError}
                  </div>
                )}
                <form onSubmit={isSignUp ? handleSignUp : handleLogin} className="space-y-3">
                  {/* Smoothly Expanding / Collapsing Full Name Field */}
                  <div
                    className={`grid transition-[grid-template-rows,opacity,margin] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      isSignUp ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0 -mt-3 pointer-events-none"
                    }`}
                  >
                    <div className="overflow-hidden min-h-0">
                      <div className="space-y-1.5 pb-0.5">
                        <Label htmlFor="signup-name" className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground font-bold">{tr("Full Name")}</Label>
                        <div className="relative group">
                          <User className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground group-focus-within:text-foreground transition-colors" />
                          <Input
                            id="signup-name"
                            placeholder={nameText || tr("Your Name")}
                            value={signUpName}
                            onChange={(e) => setSignUpName(e.target.value)}
                            required={isSignUp}
                            tabIndex={isSignUp ? 0 : -1}
                            className="pl-10 rounded-[8px] border-white/[0.12] bg-white/[0.03] focus:bg-white/[0.05] focus:border-foreground/60 focus:ring-0 h-10 font-mono text-base sm:text-xs transition-colors"
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="auth-email" className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground font-bold">{tr("Email Address")}</Label>
                    <div className="relative group">
                      <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground group-focus-within:text-foreground transition-colors" />
                      <Input
                        id="auth-email"
                        type="email"
                        placeholder={emailText || tr("you@domain.com")}
                        value={isSignUp ? signUpEmail : loginEmail}
                        onChange={(e) => (isSignUp ? setSignUpEmail(e.target.value) : setLoginEmail(e.target.value))}
                        required
                        className="pl-10 rounded-[8px] border-white/[0.12] bg-white/[0.03] focus:bg-white/[0.05] focus:border-foreground/60 focus:ring-0 h-10 font-mono text-base sm:text-xs transition-colors"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between items-center">
                      <Label htmlFor="auth-password" title="password" className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground font-bold">{tr("Password")}</Label>
                      {!isSignUp && (
                        <button
                          type="button"
                          onClick={async () => {
                            if (!loginEmail) {
                              toast.info(tr("Please enter your email address first, then click Forgot Password."))
                              return
                            }
                            try {
                              // Implicit flow: the link then works in any browser, not only the one that asked (the APK asks, Chrome opens it)
                              const mailer = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
                                auth: { flowType: "implicit", persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
                              })
                              const { error } = await mailer.auth.resetPasswordForEmail(loginEmail, {
                                redirectTo: `${window.location.origin}/auth/confirm?type=recovery`
                              })
                              if (error) throw error
                              toast.success(tr("Password reset instructions sent to your email."))
                            } catch (err: any) {
                              toast.error(tr(err.message) || tr("Failed to dispatch password reset."))
                            }
                          }}
                          className="text-[9.5px] font-mono uppercase text-muted-foreground hover:text-foreground underline decoration-dotted cursor-pointer"
                        >{tr("Forgot Password?")}</button>
                      )}
                    </div>
                    <div className="relative group">
                      <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground group-focus-within:text-foreground transition-colors" />
                      <Input
                        id="auth-password"
                        type="password"
                        placeholder="••••••••"
                        value={isSignUp ? signUpPassword : loginPassword}
                        onChange={(e) => (isSignUp ? setSignUpPassword(e.target.value) : setLoginPassword(e.target.value))}
                        required
                        className="pl-10 rounded-[8px] border-white/[0.12] bg-white/[0.03] focus:bg-white/[0.05] focus:border-foreground/60 focus:ring-0 h-10 font-mono text-base sm:text-xs transition-colors"
                      />
                    </div>
                  </div>

                  <Button
                    type="submit"
                    disabled={isLoading || isGoogleLoading}
                    className="w-full h-10 rounded-[8px] bg-foreground text-background hover:bg-foreground/90 uppercase text-xs font-mono font-bold tracking-widest gap-2 cursor-pointer transition-all mt-1"
                  >
                    {isLoading ? (isSignUp ? tr("Creating Account...") : tr("Signing In...")) : (
                      <>
                        {isSignUp ? tr("Create Free Account") : tr("Sign In")} <ArrowRight className="h-3.5 w-3.5" />
                      </>
                    )}
                  </Button>
                </form>

                {/* Clean OR Divider */}
                <div className="relative flex items-center justify-center py-3.5">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-white/[0.08]" />
                  </div>
                  <span className="relative bg-[#101015] px-2.5 text-[9px] uppercase font-mono text-muted-foreground font-bold tracking-widest leading-none select-none">{tr("OR")}</span>
                </div>

                {/* Google OAuth Button (Web + Android Chrome Custom Tab) */}
                <Button
                  type="button"
                  onClick={handleGoogleAuth}
                  disabled={isGoogleLoading || isLoading}
                  className="w-full h-10 rounded-[8px] bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.12] text-foreground font-mono text-xs uppercase font-bold tracking-wider cursor-pointer shadow-xs flex items-center justify-center gap-2.5 transition-all hover:border-white/[0.22] active:scale-[0.99]"
                >
                  <GoogleIcon />
                  <span>{isGoogleLoading ? tr("Connecting...") : (isSignUp ? tr("Sign Up with Google") : tr("Continue with Google"))}</span>
                </Button>

                <Button
                  type="button"
                  onClick={startDemo}
                  disabled={isDemoStarting || isGoogleLoading || isLoading}
                  className="w-full h-10 mt-2.5 rounded-[8px] bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.12] text-foreground font-mono text-xs uppercase font-bold tracking-wider cursor-pointer flex items-center justify-center gap-2.5 transition-all hover:border-white/[0.22] active:scale-[0.99]"
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>{isDemoStarting ? tr("Preparing demo...") : tr("Try without account")}</span>
                </Button>
                <p className="text-[9px] font-mono text-muted-foreground/75 text-center pt-1.5">{tr("Sample data · No sign-up")}</p>

                {isSignUp && (
                  <p className="text-[9px] font-mono text-muted-foreground/75 text-center leading-tight pt-3">{tr("By registering, you confirm you are 18+ and agree to the")}{" "}
                    <Link href="/terms" className="text-foreground underline hover:text-foreground/80">{tr("Terms")}</Link>{" "}
                    {tr("and")}{" "}
                    <Link href="/privacy" className="text-foreground underline hover:text-foreground/80">{tr("Privacy")}</Link>.
                  </p>
                )}
              </CardContent>

              {/* Footer Bar */}
              <div className="py-3 px-5 border-t border-white/[0.08] bg-white/[0.02] shrink-0 text-center flex flex-col items-center justify-center space-y-1">
                {!isSignUp ? (
                  <>
                    <span className="text-[10px] font-mono text-muted-foreground uppercase">{tr("Don't have an account?")}</span>
                    <button
                      type="button"
                      onClick={() => setIsSignUp(true)}
                      className="inline-flex items-center gap-1.5 text-xs font-mono font-bold uppercase tracking-wider text-foreground hover:underline cursor-pointer"
                    >
                      <span>{tr("Create Account")}</span>
                      <ArrowRight className="h-3 w-3 text-emerald-500" />
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsSignUp(false)}
                    className="inline-flex items-center gap-1.5 text-xs font-mono font-bold uppercase tracking-wider text-foreground hover:underline cursor-pointer"
                  >
                    <ArrowLeft className="h-3 w-3 text-emerald-500" />
                    <span>{tr("Sign In to Account")}</span>
                  </button>
                )}
              </div>
            </Card>
          </div>

          {/* Direct Android APK Install (hidden when already inside native Capacitor app) */}
          {!Capacitor.isNativePlatform() && (
            <a
              href="/downloads/veril-latest.apk"
              download="Veril.apk"
              onClick={() => {
                trackJourneyEvent("apk_download_click", { source: "login" })
                navigator.sendBeacon?.("/api/events")
              }}
              className="flex items-center justify-center gap-1.5 py-1 text-[10px] font-mono uppercase tracking-wider text-muted-foreground hover:text-foreground transition-colors"
            >
              <Smartphone className="h-3 w-3 shrink-0" />
              <span className="underline underline-offset-4">{tr("Get the Android app")}</span>
            </a>
          )}

          {/* Real Privacy & Security Guarantees */}
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-center gap-2 text-[9px] sm:text-[10px] font-mono text-muted-foreground/70 uppercase tracking-wider select-none py-0.5 text-center">
              <span className="flex items-center gap-1"><Lock className="h-3 w-3 text-muted-foreground/60 shrink-0" />{tr(" 256-Bit SSL")}</span>
              <span className="text-border">·</span>
              <span className="flex items-center gap-1"><ShieldCheck className="h-3 w-3 text-muted-foreground/60 shrink-0" />{tr(" Zero Bank Passwords")}</span>
              <span className="text-border">·</span>
              <span className="flex items-center gap-1"><EyeOff className="h-3 w-3 text-muted-foreground/60 shrink-0" />{tr(" Private Data")}</span>
            </div>

            <div className="flex items-center justify-center gap-3 text-[9px] font-mono text-muted-foreground/60 uppercase">
              <Link href="/about" className="hover:text-foreground underline">{tr("About")}</Link>
              <span>·</span>
              <Link href="/terms" className="hover:text-foreground underline">{tr("Terms")}</Link>
              <span>·</span>
              <Link href="/privacy" className="hover:text-foreground underline">{tr("Privacy")}</Link>
            </div>
          </div>
        </div>
      </div>

      {/* Right Side: Telemetry Showcase */}
      <div className="hidden lg:flex lg:col-span-7 bg-transparent relative z-10 items-center justify-center p-4 lg:p-6 xl:p-8 h-full overflow-hidden">
        <AuthShowcase />
      </div>
    </main>
  )
}
