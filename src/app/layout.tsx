import type { ReactNode } from 'react'
import '@/styles/globals.css'

/**
 * Root layout. It renders no <html> of its own — the locale layout owns
 * that, because lang and dir depend on the locale segment.
 */
export default function RootLayout({ children }: { children: ReactNode }) {
  return children
}
