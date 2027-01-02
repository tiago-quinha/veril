import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Termos de utilização",
  description: "As regras para usares a Veril: conta, plano grátis, plano PRO e responsabilidades.",
  alternates: { canonical: "/terms" },
}

export default function TermsLayout({ children }: { children: React.ReactNode }) {
  return children
}
