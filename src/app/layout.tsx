import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { SystemProvider } from "@/lib/SystemContext";
import { SystemGuard } from "@/components/SystemGuard";
import { AppLayout } from "@/components/AppLayout";
import { ThemeProvider } from "@/components/theme-provider";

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
  metadataBase: new URL("https://leger-os.vercel.app"),
  title: {
    default: "Veril — Payday-Cycle Personal Finance",
    template: "%s | Veril",
  },
  description: "Payday-cycle personal finance, without sharing your bank password. Real-time capture, recency-decay burn modeling, and conversational AI CFO.",
  keywords: [
    "veril",
    "personal finance",
    "paycheck cycle budget",
    "apple pay shortcut expense tracker",
    "cash flow forecast",
    "recency decay spending",
    "pwa finance",
  ],
  authors: [{ name: "Veril" }],
  creator: "Veril",
  publisher: "Veril",
  robots: {
    index: true,
    follow: true,
  },
  openGraph: {
    type: "website",
    locale: "en_US",
    url: "https://leger-os.vercel.app",
    title: "Veril — Payday-Cycle Personal Finance",
    description: "Payday-cycle personal finance, without sharing your bank password.",
    siteName: "Veril",
  },
  twitter: {
    card: "summary_large_image",
    title: "Veril — Payday-Cycle Personal Finance",
    description: "Real-time transaction capture paired with recency-weighted cash flow modeling.",
    creator: "@verilfinance",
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

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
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
            <SystemGuard>
              <AppLayout>{children}</AppLayout>
            </SystemGuard>
          </SystemProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
