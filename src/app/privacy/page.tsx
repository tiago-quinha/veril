"use client"

import React from "react"
import Link from "next/link"
import { ShieldCheck, Lock, EyeOff, KeyRound, Database } from "lucide-react"
import { VerilLogo } from "@/components/VerilLogo"
import { t as tr } from "@/lib/i18n"

export default function PrivacyPolicyPage() {
  return (
    <div className="min-h-screen bg-background text-foreground selection:bg-foreground selection:text-background">
      {/* Top Header */}
      <header className="border-b border-border bg-card/80 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-[1500px] mx-auto px-4 sm:px-6 md:px-8 h-14 sm:h-16 flex items-center justify-between gap-2">
          <Link href="/" className="flex items-center gap-2.5 sm:gap-3 group shrink-0">
            <VerilLogo size={28} variant="blade" className="transition-transform group-hover:scale-105 sm:w-8 sm:h-8" />
            <div>
              <span className="text-xs sm:text-sm font-bold uppercase tracking-tighter block leading-none">{tr("VERIL")}</span>
              <span className="text-[7px] sm:text-[8px] font-mono text-muted-foreground uppercase tracking-widest block mt-0.5">{tr("Privacy & GDPR")}</span>
            </div>
          </Link>

          <div className="flex items-center gap-1.5 sm:gap-3 font-mono text-xs shrink-0">
            <Link
              href="/terms"
              className="px-2 sm:px-3 py-1.5 text-muted-foreground hover:text-foreground uppercase text-[10px] sm:text-[11px] font-bold transition-colors"
            >{tr("Terms of Service")}</Link>
            <Link
              href="/login"
              className="px-2.5 sm:px-4 py-1.5 sm:py-2 bg-foreground text-background hover:bg-foreground/90 uppercase text-[10px] sm:text-[11px] font-bold tracking-wider transition-colors shrink-0"
            >
              <span className="hidden xs:inline sm:inline">{tr("Open Veril →")}</span>
              <span className="xs:hidden sm:hidden">{tr("Launch →")}</span>
            </Link>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="mx-auto max-w-[1500px] p-4 sm:p-6 md:p-8 space-y-6 sm:space-y-8 md:space-y-10 pb-32 sm:pb-24 md:pb-16 w-full">
        {/* Page Header */}
        <div className="space-y-2 sm:space-y-3 max-w-4xl">
          <div className="flex items-center gap-2 sm:gap-3 text-[9px] md:text-[10px] font-mono tracking-[0.2em] uppercase text-muted-foreground">
            <ShieldCheck className="h-3.5 w-3.5 text-foreground shrink-0" />
            <span>{tr("GDPR & Privacy Architecture")}</span>
          </div>
          <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold tracking-tight uppercase leading-none break-words">{tr("Privacy Policy")}</h1>
          <p className="text-[10px] sm:text-xs font-mono text-muted-foreground uppercase tracking-wider">{tr("Last Updated: December 2026 · EU GDPR (Regulation 2016/679)")}</p>
        </div>

        {/* Security Guarantee Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 md:gap-6">
          <div className="p-4 sm:p-6 bg-card/40 border border-border space-y-2.5 sm:space-y-3">
            <div className="flex items-center justify-between">
              <span className="technical-label text-[9px] border-b border-dotted border-muted-foreground/30">{tr("CREDENTIAL PRIVACY")}</span>
              <KeyRound className="h-4 w-4 text-muted-foreground" />
            </div>
            <div className="text-xl sm:text-2xl md:text-3xl font-mono font-bold tracking-tight text-foreground">{tr("0 BANK PASSWORDS")}</div>
            <p className="text-xs text-muted-foreground font-sans leading-relaxed">{tr("We never ask for, collect, or store your online banking credentials, passwords, or PINs.")}</p>
          </div>

          <div className="p-4 sm:p-6 bg-card/40 border border-border space-y-2.5 sm:space-y-3">
            <div className="flex items-center justify-between">
              <span className="technical-label text-[9px] border-b border-dotted border-muted-foreground/30">{tr("CIPHER STANDARD")}</span>
              <Lock className="h-4 w-4 text-muted-foreground" />
            </div>
            <div className="text-xl sm:text-2xl md:text-3xl font-mono font-bold tracking-tight text-foreground">{tr("256-BIT SSL / TLS")}</div>
            <p className="text-xs text-muted-foreground font-sans leading-relaxed">{tr("All financial transactions and telemetry data are encrypted in transit and isolated with PostgreSQL RLS.")}</p>
          </div>

          <div className="p-4 sm:p-6 bg-card/40 border border-border space-y-2.5 sm:space-y-3">
            <div className="flex items-center justify-between">
              <span className="technical-label text-[9px] border-b border-dotted border-muted-foreground/30">{tr("DATA SOVEREIGNTY")}</span>
              <EyeOff className="h-4 w-4 text-muted-foreground" />
            </div>
            <div className="text-xl sm:text-2xl md:text-3xl font-mono font-bold tracking-tight text-foreground">{tr("ZERO DATA BROKERS")}</div>
            <p className="text-xs text-muted-foreground font-sans leading-relaxed">{tr("Your financial logs are strictly private. We never monetize, sell, or license user telemetry to advertisers.")}</p>
          </div>
        </div>

        {/* Content Sections */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-12">
          {/* Main Privacy Text */}
          <div className="lg:col-span-8 space-y-6 sm:space-y-8 font-sans text-xs sm:text-sm leading-relaxed text-muted-foreground order-2 lg:order-1">
            {/* Section 1 */}
            <section className="space-y-2.5 sm:space-y-3 p-4 sm:p-6 bg-card/30 border border-border/70">
              <h2 className="text-sm sm:text-base font-bold uppercase tracking-tight text-foreground flex items-center gap-2">
                <span className="font-mono text-xs text-muted-foreground">01.</span>{tr(" Data We Collect & How We Obtain It")}</h2>
              <p>{tr("We only collect data necessary to provide and calibrate personal finance projections on your behalf:")}</p>
              <ul className="list-disc pl-4 sm:pl-5 space-y-1.5 text-xs sm:text-sm">
                <li><strong>{tr("Account Identifiers:")}</strong>{tr(" Email address, optional profile name, and encrypted authentication tokens managed through Supabase Auth.")}</li>
                <li><strong>{tr("Ledger & Transaction Data:")}</strong>{tr(" Transaction dates, merchant names, signed numerical amounts, category assignments, and the original text of the statement line or payment notification it came from.")}</li>
                <li><strong>{tr("Portfolio Valuation Data:")}</strong>{tr(" Asset symbols, asset classes, quantities, unit buy prices, and historical valuation snapshots for net worth tracking.")}</li>
                <li><strong>{tr("System Preferences:")}</strong>{tr(" Preferred currency (EUR, USD, GBP), language, notification schedules, and custom AI provider configurations.")}</li>
                <li><strong>{tr("Payment Notifications (Android, optional):")}</strong>{tr(" Only from the banking apps you select. Alerts that look like security codes or marketing are dropped on your phone; the text of the others is sent to our servers and stored with the transaction.")}</li>
                <li><strong>{tr("Usage Analytics:")}</strong>{tr(" Page visits and basic device information through Vercel Web Analytics.")}</li>
              </ul>
            </section>

            {/* Section 2 */}
            <section className="space-y-2.5 sm:space-y-3 p-4 sm:p-6 bg-card/30 border border-border/70">
              <h2 className="text-sm sm:text-base font-bold uppercase tracking-tight text-foreground flex items-center gap-2">
                <span className="font-mono text-xs text-muted-foreground">02.</span>{tr(" Legal Bases for Processing under GDPR (Article 6)")}</h2>
              <p>{tr("We process your personal data under the following GDPR legal bases:")}</p>
              <ul className="list-disc pl-4 sm:pl-5 space-y-1.5 text-xs sm:text-sm">
                <li><strong>{tr("Contractual Performance (Art. 6(1)(b)):")}</strong>{tr(" Processing transactions and calculating paycheck cycle burn rates to deliver the core service you requested.")}</li>
                <li><strong>{tr("Legitimate Interests (Art. 6(1)(f)):")}</strong>{tr(" Maintaining server security, diagnosing crash reports, and preventing brute-force abuse. To stop made-up accounts, we count how many founding places each network has used, as a scrambled code with no link to your account.")}</li>
                <li><strong>{tr("Consent (Art. 6(1)(a)):")}</strong>{tr(" Reading payment notifications and sending you push notifications, both of which you switch on and can switch off.")}</li>
              </ul>
            </section>

            {/* Section 3 */}
            <section className="space-y-2.5 sm:space-y-3 p-4 sm:p-6 bg-card/30 border border-border/70">
              <h2 className="text-sm sm:text-base font-bold uppercase tracking-tight text-foreground flex items-center gap-2">
                <span className="font-mono text-xs text-muted-foreground">03.</span>{tr(" AI Ingestion & Multi-Provider Architecture")}</h2>
              <p>{tr("AI runs when you use an AI feature. On PRO it also runs on its own for bank alerts that our rules cannot read with certainty. Depending on the case, we send the provider (Google Gemini by default, or OpenAI or Groq if you configure them):")}</p>
              <ul className="list-disc pl-4 sm:pl-5 space-y-1.5 text-xs sm:text-sm">
                <li><strong>{tr("Assistant questions:")}</strong>{tr(" your question, your profile name, account identifier, income and spending targets, categories, budgets, some of your transactions, totals by month and by shop of your whole history, cards, savings goals, debts, investments and saved memories.")}</li>
                <li><strong>{tr("Voice entry, receipt scan and statement import:")}</strong>{tr(" the audio recording, the image or the statement text.")}</li>
                <li><strong>{tr("Unclear bank alerts (PRO):")}</strong>{tr(" the text of the alert, up to 600 characters.")}</li>
                <li><strong>{tr("Web questions:")}</strong>{tr(" search terms may be sent to DuckDuckGo.")}</li>
              </ul>
              <p>{tr("Each provider handles this data under its own terms. If you use your own API key, those are the terms of your account with that provider.")}</p>
            </section>

            {/* Section 4 */}
            <section className="space-y-2.5 sm:space-y-3 p-4 sm:p-6 bg-card/30 border border-border/70">
              <h2 className="text-sm sm:text-base font-bold uppercase tracking-tight text-foreground flex items-center gap-2">
                <span className="font-mono text-xs text-muted-foreground">04.</span>{tr(" Payment Processing (Stripe)")}</h2>
              <p>{tr("All subscription billing is executed directly via Stripe Elements. Payment data (credit card numbers, bank routing numbers) is transmitted directly to Stripe under PCI-DSS Level 1 compliance. Veril only stores a customer reference ID (")}<code className="font-mono text-xs bg-secondary px-1 py-0.5">stripe_customer_id</code>{tr(") and active subscription status.")}</p>
            </section>

            {/* Section 5 */}
            <section className="space-y-2.5 sm:space-y-3 p-4 sm:p-6 bg-card/30 border border-border/70">
              <h2 className="text-sm sm:text-base font-bold uppercase tracking-tight text-foreground flex items-center gap-2">
                <span className="font-mono text-xs text-muted-foreground">05.</span>{tr(" Your GDPR Rights (Articles 15, 17, 20)")}</h2>
              <p>{tr("Under EU Regulation 2016/679 and applicable global privacy legislation, you have absolute control over your personal records:")}</p>
              <ul className="list-disc pl-4 sm:pl-5 space-y-1.5 text-xs sm:text-sm">
                <li><strong>{tr("Right of Access & Portability (Arts. 15 & 20):")}</strong>{tr(" Export your complete financial data in JSON or CSV at any time via ")}<em>{tr("Settings > Account > Backup & Export")}</em>.</li>
                <li><strong>{tr("Right to Erasure (Art. 17):")}</strong>{tr(" Permanently delete your account and all associated transactions, portfolios, and balance snapshots via ")}<em>{tr("Settings > Account > Delete Account")}</em>.</li>
                <li><strong>{tr("Right to Rectification (Art. 16):")}</strong>{tr(" Edit or correct any logged expense, budget limit, or category assignment directly in the Ledger.")}</li>
                <li><strong>{tr("Right to Complain:")}</strong>{tr(" You can file a complaint with the Portuguese data protection authority (CNPD, cnpd.pt).")}</li>
              </ul>
            </section>

            {/* Section 6 */}
            <section className="space-y-2.5 sm:space-y-3 p-4 sm:p-6 bg-card/30 border border-border/70">
              <h2 className="text-sm sm:text-base font-bold uppercase tracking-tight text-foreground flex items-center gap-2">
                <span className="font-mono text-xs text-muted-foreground">06.</span>{tr(" Security, Storage & Data Retention")}</h2>
              <p>{tr("Data is hosted in isolated PostgreSQL database instances with Row Level Security (RLS) policies guaranteeing that authenticated tenants can only access records matching their verified ")}<code className="font-mono text-xs bg-secondary px-1 py-0.5">auth.uid()</code>.
              </p>
              <p>{tr("We keep your data while your account exists. Deleting your account removes your records from our live database immediately. Demo accounts are removed after about 24 hours, when the next demo starts.")}</p>
              <p>
                <strong>{tr("Services that process data for us:")}</strong>{tr(" Supabase (database and sign-in), Vercel (hosting and analytics), Stripe (payments), the AI providers above, and market price services (Yahoo Finance, CoinGecko), which receive asset symbols only. Merchant icons are loaded from Google. Some of these may process data outside the EU, including in the United States.")}</p>
            </section>
          </div>

          {/* Sidebar */}
          <div className="lg:col-span-4 space-y-4 sm:space-y-6 order-1 lg:order-2">
            <div className="p-4 sm:p-6 bg-card border border-border space-y-3.5 sm:space-y-4 font-mono text-xs">
              <span className="technical-label text-[9px] border-b border-dotted border-muted-foreground/30 w-fit">{tr("DATA PRIVACY CONTROLS")}</span>

              <div className="space-y-2.5 sm:space-y-3 text-muted-foreground text-[11px] sm:text-xs">
                <div className="flex items-start gap-2">
                  <Database className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                  <span><strong>{tr("1-Click Export:")}</strong>{tr(" Download all records in JSON or CSV at any time.")}</span>
                </div>
                <div className="flex items-start gap-2">
                  <EyeOff className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                  <span><strong>{tr("Privacy Mode:")}</strong>{tr(" Built-in UI toggle masks balances in public.")}</span>
                </div>
                <div className="flex items-start gap-2">
                  <Lock className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                  <span><strong>{tr("Instant Erasure:")}</strong>{tr(" One-tap complete GDPR account wipeout.")}</span>
                </div>
              </div>

              <div className="pt-3 sm:pt-4 border-t border-border/60">
                <Link
                  href="/terms"
                  className="w-full py-2.5 px-4 bg-secondary hover:bg-secondary/80 text-foreground text-center font-bold uppercase tracking-wider block transition-colors border border-border text-[10px] sm:text-xs"
                >{tr("Read Terms of Service →")}</Link>
              </div>
            </div>

            <div className="p-4 sm:p-6 bg-card/20 border border-border space-y-2 text-[10px] sm:text-[11px] font-mono text-muted-foreground">
              <span className="text-foreground font-bold uppercase text-xs block">{tr("Privacy Contact")}</span>
              <p className="leading-relaxed">{tr("To exercise your statutory data rights or submit inquiries, email getverilapp@gmail.com or use the in-app feedback form.")}</p>
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}
