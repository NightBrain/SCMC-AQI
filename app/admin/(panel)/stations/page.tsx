import StationsTable from '@/components/admin/StationsTable';
import { getSiteConfig } from '@/lib/config/store';

export default async function StationsPage() {
  const cfg = await getSiteConfig();
  return <StationsTable stations={cfg.stations} />;
}
