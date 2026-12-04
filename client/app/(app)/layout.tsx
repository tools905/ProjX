import { AppShell } from '@/components/app-shell';
import { MeProvider } from '@/components/me-provider';
import { ToastProvider } from '@/components/ui';
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <MeProvider><ToastProvider><AppShell>{children}</AppShell></ToastProvider></MeProvider>;
}
