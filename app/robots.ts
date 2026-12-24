import type { MetadataRoute } from 'next'

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/'],
        disallow: [
          '/api/',
          '/admin/',
          '/creator/',
          '/translator/',
          '/chat/',
          '/messages/',
          '/inventory/',
          '/coins/',
          '/shop/',
          '/settings/',
          '/notifications/',
          '/bookmark/',
          '/history/',
          '/profile/',
          '/login',
          '/register',
        ],
      },
    ],
    sitemap: 'https://ellaria-nine.vercel.app/sitemap.xml',
    host: 'https://ellaria-nine.vercel.app',
  }
}
