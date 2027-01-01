# Veril — Payday-Cycle Personal Finance

> **Your bank thinks it's the 25th. Your wallet knows it's Day 1.**  
> Payday-cycle liquidity forecasting, zero-credential expense capture, savings pockets, subscription radar, and multi-asset portfolio tracking — without ever sharing your bank password.

[![Live App](https://img.shields.io/badge/Live%20App-https%3A%2F%2Fgetveril.com-10b981?style=for-the-badge)](https://getveril.com)
[![About & FAQ](https://img.shields.io/badge/Overview-getveril.com%2Fabout-18181b?style=for-the-badge)](https://getveril.com/about)
[![Next.js 16](https://img.shields.io/badge/Next.js-16.2-black?style=for-the-badge&logo=next.js)](https://nextjs.org/)
[![React 19](https://img.shields.io/badge/React-19-blue?style=for-the-badge&logo=react)](https://react.dev/)
[![Capacitor Native](https://img.shields.io/badge/Capacitor-Android%20Native-3880ff?style=for-the-badge&logo=capacitor)](https://capacitorjs.com/)
[![Supabase](https://img.shields.io/badge/Database-Supabase%20Postgres-3ecf8e?style=for-the-badge&logo=supabase)](https://supabase.com/)
[![License: Proprietary](https://img.shields.io/badge/License-Proprietary%20%2F%20All%20Rights%20Reserved-red?style=for-the-badge)](./LICENSE)

---

## Live Access

* **Web Application / PWA:** [https://getveril.com](https://getveril.com) (Install via Safari / Chrome *"Add to Home Screen"*)
* **Product Overview & FAQ (EN / PT):** [https://getveril.com/about](https://getveril.com/about)
* **AI Search Index (`llms.txt`):** [https://getveril.com/llms.txt](https://getveril.com/llms.txt)
* **TikTok:** [@getveril](https://www.tiktok.com/@getveril)

---

## Why Veril Exists

Most personal finance apps (YNAB, Wallet, Monarch, Copilot) charge **$70–$120/year** while relying on third-party Open Banking aggregators (Plaid, Salt Edge, GoCardless):
1. **Fragile Bank Syncs:** Connections have to be renewed again and again, and often miss instant local payments like **MB WAY**.
2. **Another Company in the Middle:** A third party gets access to the bank account.
3. **The Calendar Month Lie:** Rigid Day 1–31 budgets ignore that real life runs from **payday to payday**.

**Veril (`getveril.com`)** fixes all three with zero-credential ingestion, true payday-cycle budgeting, and empirical cash flow math.

---

## Core Capabilities

### 1. Dynamic Payday-Cycle Budgeting
* Anchors budgets, safe-to-spend daily limits, and end-of-cycle liquidity projections to the exact date your salary arrives (monthly, bi-weekly, weekly, or calendar mode). Payday cycles are a PRO feature; the first 100 accounts get PRO free for 6 months.

### 2. Zero-Credential Real-Time Capture
* **Android Native:** `NotificationListenerService` reads alerts only from the banking apps the user selects (MB WAY, Revolut, Wise, Santander, CGD, ActivoBank, Millennium and others). Only Santander has been proven in daily use so far; alerts from the others are still to be confirmed. Alerts that match security-code or marketing patterns are dropped on the device. The text of other alerts is sent to Veril's servers and stored with the transaction it creates.
* **iOS & Web:** Private Apple Pay Shortcuts webhook (`/shortcuts/apple-pay`), multilingual voice dictation, and drag-and-drop PDF/TXT/CSV bank statement import with smart deduplication.

### 3. Recency-Decay Liquidity Engine
* Variable spending velocity uses exponential time-decay weighting (15-day half-life by default, adjustable) blended with heavy current-cycle alpha ($\alpha \ge 0.65$) to forecast your real end-of-cycle balance before you hit zero.

### 4. Savings Pockets, Rollover Budgets, Subscription Radar & Portfolio
* **Pockets:** Separate emergency reserves and goals on Day 1 of your salary cycle.
* **Budgets:** Category limits with rollover enabled by default.
* **Subscription Radar:** Automatically detects monthly & annual recurring charges and flags silent price hikes.
* **Multi-Asset Portfolio:** Tracks Stocks, ETFs, and Crypto across brokers (XTB, DEGIRO, Trade Republic) with live market prices.
* **Conversational AI Assistant:** Multi-provider support (Gemini, OpenAI, Groq, local Ollama) with natural-language forecast overrides and batch categorization.

---

## Tech Stack

* **Frontend:** Next.js 16.2 (Turbopack, App Router), React 19, Tailwind CSS 4, Lucide Icons, Recharts, Framer Motion.
* **Backend & Database:** Supabase (PostgreSQL with Row Level Security, Auth, Storage).
* **Mobile Runtime:** Capacitor 6 with native Android Java bridge.
* **Hosting & Edge:** Vercel + Cloudflare DNS (`https://getveril.com`).

---

## Building the Android app

Needs Node 22, JDK 21 and the Android SDK (platform 36). The app address is `server.url` in `capacitor.config.ts`.

```sh
npm ci
npx cap sync android
cd android && ./gradlew testDebugUnitTest assembleRelease
```

Release signing is read from `VERIL_KEYSTORE_FILE`, `VERIL_KEYSTORE_PASSWORD`, `VERIL_KEY_ALIAS` and `VERIL_KEY_PASSWORD`. Without them the release APK is unsigned. Never commit a keystore. Raise `versionCode` in `android/app/build.gradle` for every published build.

## License & Intellectual Property

Copyright © 2026 Veril (`getveril.com`). All Rights Reserved.

Veril is source-available software provided under a **Strict Proprietary License**. See [LICENSE](./LICENSE) for full terms.
