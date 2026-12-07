import React, { Suspense } from 'react';
import { AppShell } from '@/components/layout/app-shell';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppShell>
      <Suspense fallback={<div className="p-8 text-sm text-muted-foreground">Loading...</div>}>
        {children}
      </Suspense>
    </AppShell>
  );
}
