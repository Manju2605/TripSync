'use client';

import React, { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { X } from 'lucide-react';
import { useAuth } from '@/components/providers';
import { SyncyAvatar } from '@/components/syncy/SyncyAvatar';
import { SyncyChatPanel } from '@/components/syncy/SyncyChatPanel';

const OPEN_STATE_KEY = 'syncy-widget-open';
const TOOLTIP_DISMISSED_KEY = 'syncy-tooltip-dismissed';

/**
 * Global floating Syncy launcher and expandable AI travel assistant.
 * Renders only for authenticated users inside the app shell.
 */
export function SyncyWidget() {
  const { user, profile } = useAuth();
  const pathname = usePathname();
  const prefersReduced = useReducedMotion();

  const [mounted, setMounted] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [showTooltip, setShowTooltip] = useState(false);

  useEffect(() => {
    setMounted(true);
    try {
      const savedOpen = localStorage.getItem(OPEN_STATE_KEY);
      if (savedOpen === 'true') {
        setIsOpen(true);
      } else {
        const dismissed = localStorage.getItem(TOOLTIP_DISMISSED_KEY);
        if (!dismissed) setShowTooltip(true);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  if (!mounted || !user) return null;

  const setOpenPersisted = (next: boolean) => {
    setIsOpen(next);
    if (next) setShowTooltip(false);
    try {
      localStorage.setItem(OPEN_STATE_KEY, String(next));
      if (next) localStorage.setItem(TOOLTIP_DISMISSED_KEY, 'true');
    } catch {
      // Ignore storage errors
    }
  };

  const dismissTooltip = (e: React.MouseEvent) => {
    e.stopPropagation();
    setShowTooltip(false);
    try {
      localStorage.setItem(TOOLTIP_DISMISSED_KEY, 'true');
    } catch {
      // Ignore
    }
  };

  const firstName = profile?.full_name?.split(' ')[0];

  return (
    <>
      <AnimatePresence>
        {isOpen && (
          <SyncyChatPanel
            userId={user.id}
            currentRoute={pathname}
            onMinimize={() => setOpenPersisted(false)}
            onClose={() => setOpenPersisted(false)}
          />
        )}
      </AnimatePresence>

      {!isOpen && (
        <div
          className={
            pathname?.startsWith('/chat')
              ? 'pointer-events-none fixed right-3 top-[4.5rem] z-40 flex flex-col items-end gap-2 sm:right-6 sm:top-20'
              : 'pointer-events-none fixed bottom-28 right-4 z-40 flex flex-col items-end gap-2 lg:bottom-[68px] lg:right-6'
          }
        >
          <AnimatePresence>
            {showTooltip && (
              <motion.div
                initial={prefersReduced ? false : { opacity: 0, y: 6, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={prefersReduced ? undefined : { opacity: 0, y: 4, scale: 0.95 }}
                className="pointer-events-auto flex items-center gap-2 rounded-2xl border border-border/80 bg-card px-3.5 py-2 text-xs shadow-lg dark:border-white/15 dark:bg-[#0d192e]"
              >
                <button
                  type="button"
                  onClick={() => setOpenPersisted(true)}
                  className="text-left font-medium text-foreground hover:text-cyan-600 dark:hover:text-cyan-300"
                >
                  {firstName ? `Hey ${firstName}!` : 'Hey!'} Ask Syncy about trips &amp; expenses
                </button>
                <button
                  type="button"
                  onClick={dismissTooltip}
                  aria-label="Dismiss welcome tooltip"
                  className="rounded-full p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="h-3 w-3" />
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          <motion.button
            type="button"
            onClick={() => setOpenPersisted(true)}
            onMouseEnter={() => setHovered(true)}
            onMouseLeave={() => setHovered(false)}
            whileHover={prefersReduced ? undefined : { scale: 1.06 }}
            whileTap={prefersReduced ? undefined : { scale: 0.96 }}
            aria-label="Open Syncy AI Travel Companion"
            className="pointer-events-auto group relative flex h-14 w-14 items-center justify-center rounded-full border border-sky-200/90 bg-gradient-to-br from-white via-sky-50 to-cyan-100 shadow-[0_10px_28px_rgba(8,145,178,0.28)] transition-shadow hover:shadow-[0_12px_32px_rgba(34,211,238,0.42)] focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 dark:border-cyan-400/35 dark:from-[#0f223d] dark:via-[#0b182e] dark:to-[#0d2740]"
          >
            <SyncyAvatar size={46} mood={hovered ? 'waving' : 'idle'} floating />
            <span
              className="absolute bottom-0.5 right-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full border-2 border-white bg-emerald-500 dark:border-[#0b182e]"
              aria-hidden="true"
            />
          </motion.button>
        </div>
      )}
    </>
  );
}
