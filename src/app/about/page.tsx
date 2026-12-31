import type { Metadata } from "next"
import Link from "next/link"
import { ArrowRight, ShieldCheck, CalendarClock, Radar, PiggyBank, TrendingUp, Sparkles } from "lucide-react"

export const metadata: Metadata = {
  title: "About Veril — Payday-Cycle Personal Finance App (EN / PT)",
  description:
    "Discover Veril (getveril.com): the personal finance app built around your real payday cycle without sharing bank passwords. Works with MB WAY, Revolut, European banks, Apple Pay, and multi-asset portfolios.",
  alternates: {
    canonical: "https://getveril.com/about",
  },
}

const FAQ_ITEMS = [
  {
    q: "What is Veril (getveril.com)?",
    a: "Veril is a personal finance web, PWA, and Android app engineered around your real payday cycle (e.g., Day 25 to Day 24) instead of arbitrary calendar months (Day 1 to 31). It tracks expenses, subscriptions, savings pockets, and investments without ever asking for your banking password.",
  },
  {
    q: "Does Veril require my bank login or Open Banking credentials?",
    a: "No. Veril never asks for banking passwords or third-party Open Banking aggregators (Plaid, Salt Edge, GoCardless). On Android, with your permission, Veril reads alerts only from the banking apps you select (such as MB WAY, Revolut, Santander, CGD, ActivoBank, Millennium and Wise). Alerts that match security-code or marketing patterns are dropped on your phone. The text of other alerts is sent to Veril's servers and stored with the transaction. On iOS and Web, you can use Apple Pay Shortcuts, voice capture, or drag-and-drop PDF/CSV bank statement imports.",
  },
  {
    q: "Como funciona o Veril em Portugal?",
    a: "O Veril foi desenhado para a realidade portuguesa e europeia: adapta-se ao dia real em que cai o teu ordenado, deteta compras de MB WAY, Revolut e bancos portugueses sem partilhares passwords bancárias, separa poupanças em Pockets, identifica subscrições silenciosas no Radar e acompanha o teu portefólio (XTB, DEGIRO, Trade Republic).",
  },
  {
    q: "Is Veril free? How does it compare to YNAB or Wallet by BudgetBakers?",
    a: "Yes, there is a free plan with statement imports, budgets, pockets, subscription radar, and calendar-month tracking. Payday cycles, automatic capture, balance forecasts, and Veril AI are part of PRO (€4.99/month), which is currently unlocked for every account as a promotion. There is no $100/year aggregator tax and no broken 90-day PSD2 re-authentications.",
  },
]

const FAQ_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: FAQ_ITEMS.map((item) => ({
    "@type": "Question",
    name: item.q,
    acceptedAnswer: {
      "@type": "Answer",
      text: item.a,
    },
  })),
}

export default function AboutVerilPage() {
  return (
    <main className="min-h-screen w-full bg-[#09090b] text-zinc-100">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(FAQ_JSON_LD) }}
      />

      <div className="mx-auto max-w-4xl px-6 py-16 md:py-24 space-y-16">
        {/* Top Nav */}
        <header className="flex items-center justify-between border-b border-zinc-800/80 pb-6">
          <Link href="/" className="flex items-center gap-3">
            <span className="font-sans text-xl font-black tracking-tight text-white">
              VERIL<span className="text-emerald-500">.</span>
            </span>
            <span className="font-mono text-[11px] uppercase tracking-widest text-zinc-500">
              getveril.com
            </span>
          </Link>
          <div className="flex items-center gap-3">
            <Link
              href="/login"
              className="px-4 py-2 font-mono text-xs uppercase tracking-wider text-zinc-300 hover:text-white transition-colors"
            >
              Sign In
            </Link>
            <Link
              href="/signup"
              className="inline-flex items-center gap-2 bg-emerald-500 px-4 py-2 font-mono text-xs font-bold uppercase tracking-wider text-zinc-950 hover:bg-emerald-400 transition-colors"
            >
              Start Free <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </header>

        {/* Hero */}
        <section className="space-y-6">
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-emerald-500">
            Payday-Cycle Personal Finance · Finanças Pessoais Sem Passwords Bancárias
          </p>
          <h1 className="font-sans text-4xl md:text-6xl font-bold tracking-tight text-white leading-[1.05]">
            Your bank thinks it&apos;s the 25th. Your wallet knows it&apos;s Day 1.
          </h1>
          <p className="text-lg text-zinc-400 max-w-2xl leading-relaxed">
            <strong className="text-zinc-100">Veril</strong> (getveril.com) is an empirical personal finance app
            built around your actual salary deposit cycle — with zero bank password sharing, real-time expense
            capture (MB WAY, Revolut, Apple Pay, European banks), recency-decay cash flow forecasting, savings
            pockets, subscription radar, and portfolio tracking.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Link
              href="/signup"
              className="inline-flex items-center gap-2 bg-emerald-500 px-6 py-3 font-mono text-xs font-bold uppercase tracking-wider text-zinc-950 hover:bg-emerald-400 transition-colors"
            >
              Create Free Account <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/shortcuts/apple-pay"
              className="inline-flex items-center gap-2 border border-zinc-800 bg-zinc-900/60 px-6 py-3 font-mono text-xs uppercase tracking-wider text-zinc-200 hover:border-zinc-700 transition-colors"
            >
              iOS Apple Pay Setup
            </Link>
          </div>
        </section>

        {/* Core Capabilities Grid */}
        <section className="grid gap-4 md:grid-cols-2">
          {[
            {
              icon: CalendarClock,
              title: "True Payday Cycles",
              desc: "Track spending from payday to payday instead of artificial Day 1–31 calendar months. See your exact Safe-to-Spend today.",
            },
            {
              icon: ShieldCheck,
              title: "Zero Bank Passwords",
              desc: "No Plaid, Salt Edge, or broken 90-day Open Banking re-logins. Android bank alert capture, Apple Pay Shortcuts, or PDF/CSV import.",
            },
            {
              icon: PiggyBank,
              title: "Savings Pockets & Rollover Budgets",
              desc: "Separate emergency funds and goals on Day 1 of your paycheck cycle with automatic rollover category limits.",
            },
            {
              icon: Radar,
              title: "Subscription Radar",
              desc: "Automatically detects recurring monthly and annual charges and flags silent price hikes before they drain your account.",
            },
            {
              icon: TrendingUp,
              title: "Multi-Asset Portfolio",
              desc: "Track Stocks, ETFs, and Crypto across brokers (XTB, DEGIRO, Trade Republic) with live market prices.",
            },
            {
              icon: Sparkles,
              title: "Conversational AI & Voice Capture",
              desc: "Dictate expenses naturally in Portuguese or English, batch-categorize transactions, and apply natural-language forecast overrides.",
            },
          ].map((feat) => (
            <article key={feat.title} className="border border-zinc-800/90 bg-zinc-950/70 p-6 space-y-3">
              <feat.icon className="h-5 w-5 text-emerald-500" />
              <h2 className="font-sans text-lg font-bold text-white">{feat.title}</h2>
              <p className="text-sm text-zinc-400 leading-relaxed">{feat.desc}</p>
            </article>
          ))}
        </section>

        {/* PT-PT Summary Section for Portuguese Search Intent */}
        <section className="border border-zinc-800/90 bg-zinc-950/60 p-8 space-y-4">
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-emerald-500">
            Portugal &amp; Europa · Gestão Financeira Pessoal
          </p>
          <h2 className="font-sans text-2xl font-bold text-white">
            App de finanças pessoais em Portugal sem partilhar passwords bancárias
          </h2>
          <p className="text-sm text-zinc-400 leading-relaxed">
            O <strong className="text-zinc-200">Veril</strong> foi criado para quem recebe o ordenado num banco
            tradicional, usa MB WAY ou Revolut no dia a dia e investe em corretoras como XTB, DEGIRO ou Trade
            Republic. Em vez de cortar as contas no mês civil (dia 1 a 31), o Veril alinha o orçamento ao dia real
            em que recebes o salário e calcula quanto podes gastar hoje já com despesas fixas e poupanças protegidas.
          </p>
        </section>

        {/* FAQ Section */}
        <section className="space-y-6">
          <h2 className="font-sans text-2xl font-bold text-white">Frequently Asked Questions</h2>
          <div className="divide-y divide-zinc-800 border-y border-zinc-800">
            {FAQ_ITEMS.map((item) => (
              <div key={item.q} className="py-5 space-y-2">
                <h3 className="font-sans text-base font-semibold text-zinc-100">{item.q}</h3>
                <p className="text-sm text-zinc-400 leading-relaxed">{item.a}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Footer */}
        <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-zinc-800/80 pt-8 font-mono text-xs text-zinc-500">
          <span>VERIL · https://getveril.com</span>
          <div className="flex items-center gap-5">
            <Link href="/privacy" className="hover:text-zinc-300">Privacy</Link>
            <Link href="/terms" className="hover:text-zinc-300">Terms</Link>
            <Link href="/login" className="hover:text-zinc-300">Sign In</Link>
          </div>
        </footer>
      </div>
    </main>
  )
}
