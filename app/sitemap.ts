import type { MetadataRoute } from 'next';
import { getSiteConfig } from '@/lib/config/store';
import { getSiteUrl } from '@/lib/metadata';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const site = await getSiteUrl();
  const cfg = await getSiteConfig();
  // สถานีหลักอยู่ที่ / และ /detail ส่วนสถานีอื่นที่เปิดอยู่อยู่ที่ /s/<slug>
  const others = cfg.stations.filter((st) => st.enabled && !st.isDefault);
  return [
    { url: site, changeFrequency: 'hourly', priority: 1 },
    { url: `${site}/detail`, changeFrequency: 'hourly', priority: 0.8 },
    { url: `${site}/calendar`, changeFrequency: 'daily', priority: 0.5 },
    { url: `${site}/map`, changeFrequency: 'hourly', priority: 0.5 },
    ...others.flatMap((st): MetadataRoute.Sitemap => [
      { url: `${site}/s/${encodeURIComponent(st.slug)}`, changeFrequency: 'hourly', priority: 0.7 },
      { url: `${site}/s/${encodeURIComponent(st.slug)}/detail`, changeFrequency: 'hourly', priority: 0.6 },
      { url: `${site}/s/${encodeURIComponent(st.slug)}/calendar`, changeFrequency: 'daily', priority: 0.4 },
      { url: `${site}/s/${encodeURIComponent(st.slug)}/map`, changeFrequency: 'hourly', priority: 0.3 },
    ]),
  ];
}
