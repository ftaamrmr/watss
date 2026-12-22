import type { MetadataRoute } from 'next';
import { origin } from './public-metadata';

export const dynamic = 'force-dynamic';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: origin
      ? {
          userAgent: '*',
          allow: '/',
          disallow: [
            '/api/',
            '/admin',
            '/auth/',
            '/join/',
            '/dashboard',
            '/inbox',
            '/contacts',
            '/settings',
            '/integrations/',
            '/onboarding',
          ],
        }
      : { userAgent: '*', disallow: '/' },
    sitemap: origin ? origin + '/sitemap.xml' : undefined,
  };
}
