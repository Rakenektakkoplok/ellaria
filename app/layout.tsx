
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
  metadataBase: new URL('https://ellaria-nine.vercel.app'),
  alternates: { canonical: '/' },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1, 'max-video-preview': -1 },
  },
  openGraph: {
    type: 'website',
    locale: 'id_ID',
    url: 'https://ellaria-nine.vercel.app',
    siteName: 'Ellaria',
    title: 'Ellaria — Temukan Cerita dan Komunitas',
    description: 'Temukan komik, cerita, dan komunitas kreatif di Ellaria.',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Ellaria — Temukan Cerita dan Komunitas',
    description: 'Temukan komik, cerita, dan komunitas kreatif di Ellaria.',
  },
  title: {
    default: 'Ellaria',
    template: '%s | Ellaria',
  },
  description: 'Temukan komik, cerita, dan komunitas kreatif di Ellaria.',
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
          <div className="min-h-screen pb-[calc(16px+env(safe-area-inset-bottom))] md:pb-0">
            {children}
            <BottomNav />
          </div>
          <div className="pb-3 md:pb-0">
            <Footer />
          </div>
        </Providers>
      </body>
    </html>
  )
}
    
