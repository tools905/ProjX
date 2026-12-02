'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { ROLE_HOME, type Me } from '@projx/shared';
import { api } from '@/lib/api';

/** "/" → landing page of the active role. */
export default function Index() {
  const router = useRouter();
  useEffect(() => {
    api<Me>('/v1/me').then((me) => router.replace(ROLE_HOME[me.activeRole])).catch(() => router.replace('/login'));
  }, [router]);
  return null;
}
