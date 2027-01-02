import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Política de privacidade",
  description: "Que dados a Veril guarda, para que servem e como os apagas. A Veril nunca te pede a password do banco.",
  alternates: { canonical: "/privacy" },
}

export default function PrivacyLayout({ children }: { children: React.ReactNode }) {
  return children
}
