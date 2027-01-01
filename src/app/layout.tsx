import type { Metadata, Viewport } from "next";
import { STORAGE_MIGRATION_SCRIPT } from "@/lib/storage-migration";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { SystemProvider } from "@/lib/SystemContext";
import { LocaleGate } from "@/components/LocaleGate";
import { SystemGuard } from "@/components/SystemGuard";
import { AppLayout } from "@/components/AppLayout";
import { ThemeProvider } from "@/components/theme-provider";
import { VercelAnalyticsTracker } from "@/components/VercelAnalyticsTracker";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const viewport: Viewport = {
  themeColor: "#09090b",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export const metadata: Metadata = {
  metadataBase: new URL("https://getveril.com"),
  alternates: {
    canonical: "https://getveril.com",
  },
  title: {
    default: "Veril — Payday-Cycle Personal Finance App (Zero Bank Passwords)",
    template: "%s | Veril",
  },
  description:
    "Veril (getveril.com) is the personal finance app built around your real payday cycle — without sharing your bank password. Track spending, MB WAY & Revolut alerts, subscriptions, savings pockets, and portfolio in one place.",
  keywords: [
    "Veril",
    "Veril app",
    "GetVeril",
    "Véril",
    "Veril finance",
    "Veril finanças",
    "payday cycle budget app",
    "paycheck cycle personal finance",
    "budget app without bank login",
    "expense tracker without bank password",
    "app finanças pessoais portugal",
    "controlar despesas portugal",
    "app despesas mb way",
    "alternativa ynab portugal",
    "orçamento ciclo de ordenado",
    "gestão financeira pessoal",
    "subscription tracker",
    "cash flow forecast",
    "recency decay spending",
    "pwa finance app",
  ],
  authors: [{ name: "Veril", url: "https://getveril.com" }],
  creator: "Veril",
  publisher: "Veril",
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  openGraph: {
    type: "website",
    locale: "en_US",
    alternateLocale: ["pt_PT"],
    url: "https://getveril.com",
    title: "Veril — Payday-Cycle Personal Finance (Zero Bank Passwords)",
    description:
      "Track your real salary cycle instead of Day 1–31 calendar months. Real-time capture, recency-decay burn forecasting, pockets, and portfolio tracking with zero bank credentials.",
    siteName: "Veril",
    images: [
      {
        url: "/icon-512.png",
        width: 512,
        height: 512,
        alt: "Veril Personal Finance App",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Veril — Payday-Cycle Personal Finance",
    description:
      "Personal finance anchored to your real payday cycle. Zero bank passwords, instant capture, and mathematical burn forecasting.",
    creator: "@getveril",
    images: ["/icon-512.png"],
  },
  verification: {
    google: "wI5Q6JmT6qI670OSc49lBAloDVlhXX3-YVDCEQKQffo",
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      { url: "/favicon-16x16.png", sizes: "16x16", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
    shortcut: "/favicon.ico",
  },
};

const JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "SoftwareApplication",
      "@id": "https://getveril.com/#app",
      name: "Veril",
      alternateName: ["Veril App", "GetVeril", "Véril", "Veril Finance", "Veril Finanças"],
      url: "https://getveril.com",
      applicationCategory: "FinanceApplication",
      operatingSystem: "Web, PWA, Android, iOS",
      inLanguage: ["en", "pt-PT"],
      description:
        "Payday-cycle personal finance app with zero bank password sharing, real-time notification capture (MB WAY, Revolut, European banks), recency-decay cash flow forecasting, savings pockets, subscription radar, and multi-asset portfolio tracking.",
      offers: {
        "@type": "Offer",
        price: "0",
        priceCurrency: "EUR",
        description: "Free Core tier with optional PRO upgrade",
      },
      featureList: [
        "Dynamic Payday-Cycle Budgeting (anchored to actual salary deposit dates)",
        "Zero-Credential Notification Capture on Android & Apple Pay Shortcuts on iOS",
        "Exponential Recency-Decay Liquidity Forecasting",
        "Automatic Subscription Radar & Price-Hike Detection",
        "Savings Pockets & Rollover Category Budgets",
        "Multi-Asset Portfolio Tracker (Stocks, ETFs, Crypto)",
        "Conversational AI Financial Assistant",
      ],
      publisher: { "@id": "https://getveril.com/#org" },
    },
    {
      "@type": "Organization",
      "@id": "https://getveril.com/#org",
      name: "Veril",
      url: "https://getveril.com",
      logo: "https://getveril.com/icon-512.png",
      sameAs: [
        "https://www.tiktok.com/@getveril",
        "https://github.com/tiago-quinha/veril",
      ],
    },
    {
      "@type": "WebSite",
      "@id": "https://getveril.com/#website",
      name: "Veril",
      alternateName: ["GetVeril", "Veril App"],
      url: "https://getveril.com",
      publisher: { "@id": "https://getveril.com/#org" },
    },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="pt-PT"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: STORAGE_MIGRATION_SCRIPT }} />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }}
        />
      </head>
      <body 
        className="min-h-full flex bg-background text-foreground font-sans overflow-x-hidden max-w-full"
        suppressHydrationWarning
      >
        <ThemeProvider
          attribute="class"
          defaultTheme="dark"
          enableSystem={false}
          disableTransitionOnChange
        >
          <SystemProvider>
            <LocaleGate>
            <SystemGuard>
              <AppLayout>{children}</AppLayout>
            </SystemGuard>
            </LocaleGate>
          </SystemProvider>
          <VercelAnalyticsTracker />
        </ThemeProvider>
      </body>
    </html>
  );
}
