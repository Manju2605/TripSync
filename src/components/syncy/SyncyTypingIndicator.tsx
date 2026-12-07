'use client';

import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { SyncyAvatar } from '@/components/syncy/SyncyAvatar';

export function SyncyTypingIndicator() {
  const prefersReduced = useReducedMotion();

  return (
    <div className="flex items-end gap-2.5">
      <div className="shrink-0">
        <SyncyAvatar size={30} mood="thinking" />
      </div>
      <div className="inline-flex items-center gap-2 rounded-2xl rounded-bl-md border border-border/70 bg-muted/60 px-3.5 py-2.5 text-xs text-muted-foreground dark:border-white/10 dark:bg-white/[0.05]">
        <div className="flex items-center gap-1">
          {[0, 1, 2].map((dot) => (
            <motion.span
              key={dot}
              className="h-1.5 w-1.5 rounded-full bg-cyan-500"
              animate={prefersReduced ? undefined : { y: [0, -4, 0], opacity: [0.45, 1, 0.45] }}
              transition={
                prefersReduced
                  ? undefined
                  : { duration: 0.9, repeat: Infinity, delay: dot * 0.16, ease: 'easeInOut' }
              }
            />
          ))}
        </div>
        <span>Syncy is thinking...</span>
      </div>
    </div>
  );
}
