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
      { userAgent: 'GPTBot', disallow: ['/'] },
      { userAgent: 'ChatGPT-User', disallow: ['/'] },
      { userAgent: 'OAI-SearchBot', disallow: ['/'] },
      { userAgent: 'ClaudeBot', disallow: ['/'] },
      { userAgent: 'Claude-User', disallow: ['/'] },
      { userAgent: 'Google-Extended', disallow: ['/'] },
      { userAgent: 'Bytespider', disallow: ['/'] },
      { userAgent: 'CCBot', disallow: ['/'] },
      { userAgent: 'Meta-ExternalAgent', disallow: ['/'] },
      { userAgent: 'Applebot-Extended', disallow: ['/'] },
      { userAgent: 'Amazonbot', disallow: ['/'] },
    ],
    sitemap: 'https://ellaria-nine.vercel.app/sitemap.xml',
    host: 'https://ellaria-nine.vercel.app',
  }
}
