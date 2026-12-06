import { MaintenanceWatch } from '@/shell/MaintenanceWatch';
import { RouteProgress } from '@/shell/RouteProgress';
import { SiteFrame } from '@/shell/SiteFrame';

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <RouteProgress />
      <MaintenanceWatch />
      <SiteFrame>{children}</SiteFrame>
    </>
  );
}
