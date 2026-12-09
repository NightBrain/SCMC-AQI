import StationsTable from '@/components/admin/StationsTable';
import { sourceKeys } from '@/lib/air-service';
import { getSiteConfig } from '@/lib/config/store';
import { maskKey } from '@/lib/source-keys';

export default async function StationsPage() {
  const cfg = await getSiteConfig();
  const [waqi, openaq] = await Promise.all([sourceKeys.waqi.get(), sourceKeys.openaq.get()]);
  return <StationsTable stations={cfg.stations} keys={{ waqi: waqi ? maskKey(waqi) : null, openaq: openaq ? maskKey(openaq) : null }} />;
}
