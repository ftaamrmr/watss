import type { MetadataRoute } from 'next';
import { publicPaths, origin } from './public-metadata';

export const dynamic = 'force-dynamic';

export default function sitemap(): MetadataRoute.Sitemap {
  return origin ? publicPaths.map((path) => ({ url: origin + path })) : [];
}
