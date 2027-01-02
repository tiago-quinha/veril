import type { Metadata } from "next"

// Visitors without a session land here from the home address, so search engines should show that one
export const metadata: Metadata = {
  alternates: { canonical: "/" },
}

export default function SignupLayout({ children }: { children: React.ReactNode }) {
  return children
}
