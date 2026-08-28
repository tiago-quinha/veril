/**
 * LEGER_OS // Financial Market Trading Session & Snapshot Date Resolver
 * 
 * In global finance, equity/stock exchanges (NYSE, NASDAQ, Euronext, LSE) trade Monday-Friday.
 * From US market close (21:00 UTC) through overnight post-market and early morning (00:00 - 08:00 UTC),
 * stock quotes from market data providers (Yahoo Finance, Finnhub) represent the 
 * official settled closing prices of the PREVIOUS trading day (T - 1, or Friday if weekend).
 * 
 * This prevents overnight/early morning cron or user refreshes from generating a premature,
 * unstarted new trading day snapshot while leaving yesterday's close stuck at an intraday low.
 */

export function getEffectiveTradingSessionDate(date: Date = new Date(), hasStocks: boolean = true): string {
  const utcHours = date.getUTCHours();
  const utcDay = date.getUTCDay(); // 0 = Sunday, 6 = Saturday

  // If the user holds stocks/ETFs and the time is before morning market open (00:00 - 07:59 UTC) or on a weekend:
  if (hasStocks && (utcHours < 8 || utcDay === 0 || utcDay === 6)) {
    const prevDate = new Date(date);
    if (utcHours < 8) {
      // Overnight/early morning before 08:00 UTC -> belongs to yesterday's closing session
      prevDate.setUTCDate(prevDate.getUTCDate() - 1);
    }
    // If resulting day is Sunday (0), step back to Friday (-2 days)
    if (prevDate.getUTCDay() === 0) {
      prevDate.setUTCDate(prevDate.getUTCDate() - 2);
    } else if (prevDate.getUTCDay() === 6) {
      // If resulting day is Saturday (6), step back to Friday (-1 day)
      prevDate.setUTCDate(prevDate.getUTCDate() - 1);
    }
    return prevDate.toISOString().split("T")[0];
  }

  return date.toISOString().split("T")[0];
}
