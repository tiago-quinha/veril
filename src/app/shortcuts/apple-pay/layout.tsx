import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Registar compras do Apple Pay no iPhone",
  description: "Como criar o atalho que envia as tuas compras do Apple Pay para a Veril, passo a passo.",
  alternates: { canonical: "/shortcuts/apple-pay" },
}

export default function ApplePayLayout({ children }: { children: React.ReactNode }) {
  return children
}
