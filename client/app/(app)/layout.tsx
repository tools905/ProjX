import { AppShell } from '@/components/app-shell';
import { MeProvider } from '@/components/me-provider';
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <MeProvider><AppShell>{children}</AppShell></MeProvider>;
}
