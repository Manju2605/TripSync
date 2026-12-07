import React, { Suspense } from 'react';
import { AppShell } from '@/components/layout/app-shell';
import { HowItWorksProvider } from '@/components/help/how-it-works-context';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <HowItWorksProvider>
      <AppShell>
        <Suspense fallback={<div className="p-8 text-sm text-muted-foreground">Loading...</div>}>
          {children}
        </Suspense>
      </AppShell>
    </HowItWorksProvider>
  );
}
