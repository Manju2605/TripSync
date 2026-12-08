'use client';

import React, { useEffect, useRef } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import {
  HelpCircle,
  Receipt,
  Scale,
  Handshake,
  Wallet,
  Calculator,
  PieChart,
  Compass,
  CalendarDays,
  MapPin,
  Navigation,
  CloudSun,
  Users,
  FolderLock,
  ListChecks,
  Megaphone,
  CheckCircle2,
  Radio,
  Sparkles,
  Wrench,
  TrendingUp,
  Bot,
  FileText,
} from 'lucide-react';
import type { SyncyCommandDefinition } from '@/lib/syncy/commands/registry';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

const COMMAND_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  HelpCircle,
  Receipt,
  Scale,
  Handshake,
  Wallet,
  Calculator,
  PieChart,
  Compass,
  CalendarDays,
  MapPin,
  Navigation,
  CloudSun,
  Users,
  FolderLock,
  ListChecks,
  Megaphone,
  CheckCircle2,
  Radio,
  Sparkles,
  Wrench,
  TrendingUp,
  Bot,
  FileText,
};

interface SyncyCommandPaletteProps {
  open: boolean;
  query: string;
  commands: SyncyCommandDefinition[];
  selectedIndex: number;
  onSelect: (cmd: SyncyCommandDefinition) => void;
  onHoverIndex: (idx: number) => void;
}

function HighlightMatch({ text, query }: { text: string; query: string }) {
  const q = query.trim().replace(/^\//, '').toLowerCase();
  if (!q) return <>{text}</>;
  const idx = text.toLowerCase().indexOf(q);
  if (idx === -1) return <>{text}</>;

  return (
    <>
      {text.slice(0, idx)}
      <span className="rounded bg-cyan-500/20 px-0.5 text-cyan-600 dark:text-cyan-300">
        {text.slice(idx, idx + q.length)}
      </span>
      {text.slice(idx + q.length)}
    </>
  );
}

export function SyncyCommandPalette({
  open,
  query,
  commands,
  selectedIndex,
  onSelect,
  onHoverIndex,
}: SyncyCommandPaletteProps) {
  const prefersReduced = useReducedMotion();
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const activeEl = listRef.current?.querySelector(`[data-cmd-index="${selectedIndex}"]`);
    if (activeEl instanceof HTMLElement) {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedIndex]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={prefersReduced ? false : { opacity: 0, y: 8, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={prefersReduced ? undefined : { opacity: 0, y: 6, scale: 0.98 }}
          transition={{ duration: 0.14 }}
          role="listbox"
          aria-label="Syncy slash commands"
          className="absolute bottom-full left-3 right-3 z-50 mb-2 overflow-hidden rounded-2xl border border-border/90 bg-card/95 shadow-2xl backdrop-blur-md dark:border-white/15 dark:bg-[#0B172A]/95"
        >
          <div className="flex items-center justify-between border-b border-border/60 px-3.5 py-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground dark:border-white/10">
            <span>Syncy Commands</span>
            <span>↑↓ Navigate · Enter/Tab Select · Esc Close</span>
          </div>

          <div ref={listRef} className="max-h-64 overflow-y-auto p-1.5">
            {commands.length === 0 ? (
              <div className="px-3 py-5 text-center text-xs text-muted-foreground">
                No matching command for <code className="font-mono text-foreground">{query}</code>.
                Try <code className="font-mono text-cyan-500">/help</code>.
              </div>
            ) : (
              commands.map((cmd, idx) => {
                const Icon = COMMAND_ICONS[cmd.icon] || Sparkles;
                const isSelected = idx === selectedIndex;
                return (
                  <button
                    key={cmd.name}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    data-cmd-index={idx}
                    onMouseEnter={() => onHoverIndex(idx)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      onSelect(cmd);
                    }}
                    className={cn(
                      'flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors',
                      isSelected
                        ? 'bg-cyan-500/15 text-foreground dark:bg-cyan-500/20'
                        : 'hover:bg-muted/60 dark:hover:bg-white/[0.06]'
                    )}
                  >
                    <div
                      className={cn(
                        'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg',
                        cmd.requiresAI
                          ? 'bg-purple-500/15 text-purple-600 dark:text-purple-300'
                          : 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
                      )}
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-xs font-semibold">
                          /<HighlightMatch text={cmd.name} query={query} />
                        </span>
                        <Badge variant="outline" className="px-1.5 py-0 text-[9px]">
                          {cmd.category}
                        </Badge>
                        {cmd.requiresAI && (
                          <Badge variant="secondary" className="px-1.5 py-0 text-[9px]">
                            AI
                          </Badge>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                        {cmd.description}
                      </p>
                      <p className="mt-0.5 truncate font-mono text-[10px] text-muted-foreground/80">
                        {cmd.syntax} · e.g. {cmd.example}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
