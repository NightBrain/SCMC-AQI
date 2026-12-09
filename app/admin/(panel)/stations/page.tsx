import StationsTable from '@/components/admin/StationsTable';
import { iqairKeys } from '@/lib/air-service';
import { getSiteConfig } from '@/lib/config/store';
import { maskKey } from '@/lib/iqair';

export default async function StationsPage() {
  const cfg = await getSiteConfig();
  const key = await iqairKeys.get();
  return <StationsTable stations={cfg.stations} iqairKey={key ? maskKey(key) : null} />;
}
