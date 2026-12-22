
import type { Metadata } from 'next'
import { Plus_Jakarta_Sans, DM_Serif_Display } from 'next/font/google'
import './globals.css'
import { Providers } from '@/components/providers/Providers'
import { Navbar } from '@/components/layout/Navbar'
import Footer from '@/components/layout/Footer'
import { BottomNav } from '@/components/layout/BottomNav'

const jakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-jakarta',
  display: 'swap',
})

const dmSerif = DM_Serif_Display({
  subsets: ['latin'],
  weight: '400',
  variable: '--font-dm-serif',
  display: 'swap',
})

export const metadata: Metadata = {
  title: {
    default: 'Ellaria',
    template: '%s | Ellaria',
  },
  description: 'A place for stories and community.',
  applicationName: 'Ellaria',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Ellaria',
  },
  icons: {
    icon: '/favicon.ico',
    apple: '/apple-touch-icon.png',
  },
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="id" className={`${jakartaSans.variable} ${dmSerif.variable}`}>
      <body className="min-h-screen bg-[#192838] font-sans text-white antialiased">
        <Providers>
          <Navbar />
          <main className="min-h-screen pb-[calc(16px+env(safe-area-inset-bottom))] md:pb-0">
            {children}
          </main>
          <div className="pb-[calc(92px+env(safe-area-inset-bottom))] md:pb-0">
            <Footer />
          </div>
          <BottomNav />
        </Providers>
      </body>
    </html>
  )
}
    
