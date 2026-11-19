'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { usePortal } from '@/context/portal-context';
import { Loader2 } from 'lucide-react';

export default function PortalRootPage() {
  const router = useRouter();
  const { activeRole, isLoading, activeContext } = usePortal();

  useEffect(() => {
    if (!isLoading) {
      if (activeRole === 'TEACHER') {
        router.replace('/portal/teacher');
      } else if (activeRole === 'STUDENT') {
        router.replace('/portal/student');
      } else {
        router.replace('/portal/guardian');
      }
    }
  }, [isLoading, activeRole, router]);

  return (
    <div style={{ minHeight: '60vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', color: 'var(--text-secondary)' }}>
        <Loader2 size={20} className="animate-spin text-gold" />
        <span>Navigating to your portal experience...</span>
      </div>
    </div>
  );
}
