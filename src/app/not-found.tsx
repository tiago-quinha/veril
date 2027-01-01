import Link from "next/link"
import { t as tr } from "@/lib/i18n"

export default function NotFound() {
  return (
    <main className="min-h-[70dvh] flex flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-4xl font-bold tracking-tighter uppercase leading-none">{tr("This page does not exist")}</h1>
      <p className="text-sm text-muted-foreground">{tr("The address may be wrong, or the page may have moved.")}</p>
      <Link href="/" className="rounded-[10px] bg-foreground text-background text-sm font-bold px-5 py-3">{tr("Go to the home page")}</Link>
    </main>
  )
}
