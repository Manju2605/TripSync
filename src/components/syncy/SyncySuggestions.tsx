'use client';

import React from 'react';
import {
  Compass,
  Wallet,
  Calendar,
  Split,
  MapPin,
  TrendingDown,
} from 'lucide-react';

export const SYNCY_SUGGESTED_PROMPTS = [
  { label: 'Plan my next trip.', icon: Compass },
  { label: 'How much have I spent?', icon: Wallet },
  { label: 'Show my upcoming trips.', icon: Calendar },
  { label: 'Help me split an expense.', icon: Split },
  { label: 'Find interesting places nearby.', icon: MapPin },
  { label: 'Optimize my trip budget.', icon: TrendingDown },
] as const;

interface SyncySuggestionsProps {
  onSelect: (prompt: string) => void;
  disabled?: boolean;
  compact?: boolean;
}

export function SyncySuggestions({
  onSelect,
  disabled = false,
  compact = false,
}: SyncySuggestionsProps) {
  return (
    <div className="space-y-1.5">
      {!compact && (
        <p className="text-[11px] font-medium text-muted-foreground">Try asking Syncy:</p>
      )}
      <div className="flex flex-wrap gap-1.5">
        {SYNCY_SUGGESTED_PROMPTS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.label}
              type="button"
              disabled={disabled}
              onClick={() => onSelect(item.label)}
              className="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-background/80 px-2.5 py-1 text-[11px] font-medium text-foreground/90 transition-colors hover:border-cyan-500/50 hover:bg-cyan-500/10 hover:text-cyan-700 disabled:pointer-events-none disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.04] dark:hover:border-cyan-400/50 dark:hover:bg-cyan-400/10 dark:hover:text-cyan-200"
            >
              <Icon className="h-3 w-3 shrink-0 text-cyan-600 dark:text-cyan-400" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
