/** Whether there is anything whose price moves, so market notifications are worth showing. */
export function hasMarketHoldings(assets: { asset_type?: string | null; symbol?: string | null }[] | null | undefined) {
  return (assets || []).some((a) => a.asset_type !== "cash_equivalent" && Boolean(a.symbol?.trim()))
}
