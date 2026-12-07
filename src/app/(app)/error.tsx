'use client';

import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function AppErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center p-6 text-center">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-destructive/15 text-destructive">
        <AlertTriangle className="h-7 w-7" />
      </div>
      <h2 className="text-xl font-bold">Something went wrong</h2>
      <p className="mt-1.5 max-w-md text-sm text-muted-foreground">
        {error.message || 'An unexpected client error occurred.'}
      </p>
      <div className="mt-5 flex gap-3">
        <Button onClick={() => reset()}>
          <RefreshCw className="h-4 w-4" /> Try Again
        </Button>
        <Button variant="outline" onClick={() => window.location.reload()}>
          Reload Page
        </Button>
      </div>
    </div>
  );
}
