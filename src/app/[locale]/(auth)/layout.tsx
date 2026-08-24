import type { ReactNode } from 'react'
import { PageHeader } from '@/components/layout'

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-tas-bg">
      <PageHeader />
      <main
        id="content"
        className="flex flex-1 items-center justify-center px-4 py-10 tas-mobile:px-10 tas-mobile:py-14"
      >
        <div className="w-full max-w-[420px] animate-tas-in">{children}</div>
      </main>
    </div>
  )
}
