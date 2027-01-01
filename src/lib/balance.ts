import { mainBalance } from "./wallets"

/**
 * The snapshot to store so that the app shows what the person says is in the account now.
 * Snapshots are dated by day and today's movements are added on top, so take them out first.
 */
export function snapshotFor(
  current: number,
  txs: { amount: number | string; date: string; wallet_id?: string | null }[],
  now = new Date(),
) {
  const date = now.toISOString().slice(0, 10)
  const today = mainBalance([{ amount: 0, date }], txs)
  return { date, amount: Math.round((current - today) * 100) / 100 }
}
