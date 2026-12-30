import type { MetadataRoute } from 'next'

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/about', '/login', '/signup', '/privacy', '/terms', '/shortcuts/apple-pay', '/llms.txt'],
        disallow: ['/api/', '/system', '/auth/', '/resolve/'],
      },
      {
        userAgent: ['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'PerplexityBot', 'ClaudeBot', 'Google-Extended'],
        allow: ['/', '/about', '/llms.txt', '/privacy', '/terms', '/shortcuts/apple-pay'],
        disallow: ['/api/', '/system', '/auth/'],
      },
    ],
    sitemap: 'https://getveril.com/sitemap.xml',
    host: 'https://getveril.com',
  }
}
