'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Send } from 'lucide-react';
import {
  filterSyncyCommands,
  type SyncyCommandDefinition,
} from '@/lib/syncy/commands/registry';
import { SyncyCommandPalette } from '@/components/syncy/SyncyCommandPalette';
import { Button } from '@/components/ui/button';

interface SyncyInputProps {
  value: string;
  onChange: (val: string) => void;
  onSend: () => void;
  disabled?: boolean;
  placeholder?: string;
}

export function SyncyInput({
  value,
  onChange,
  onSend,
  disabled = false,
  placeholder = 'Ask Syncy or type / for commands...',
}: SyncyInputProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [dismissedForValue, setDismissedForValue] = useState<string | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);

  const isTypingCommandName = value.startsWith('/') && !/\s/.test(value);
  const paletteOpen = isTypingCommandName && dismissedForValue !== value && !disabled;

  const filteredCommands = useMemo(
    () => (isTypingCommandName ? filterSyncyCommands(value) : []),
    [isTypingCommandName, value]
  );

  useEffect(() => {
    setSelectedIndex(0);
    if (!isTypingCommandName) {
      setDismissedForValue(null);
    }
  }, [value, isTypingCommandName]);

  const applyCommand = (cmd: SyncyCommandDefinition) => {
    const suffix = cmd.requiredArgs.length > 0 ? ' ' : '';
    onChange(`/${cmd.name}${suffix}`);
    setDismissedForValue(`/${cmd.name}${suffix}`);
    requestAnimationFrame(() => textareaRef.current?.focus());
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (paletteOpen) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (filteredCommands.length > 0) {
          setSelectedIndex((prev) => (prev + 1) % filteredCommands.length);
        }
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (filteredCommands.length > 0) {
          setSelectedIndex((prev) =>
            (prev - 1 + filteredCommands.length) % filteredCommands.length
          );
        }
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setDismissedForValue(value);
        return;
      }
      if (e.key === 'Tab' && filteredCommands.length > 0) {
        e.preventDefault();
        applyCommand(filteredCommands[selectedIndex] || filteredCommands[0]);
        return;
      }
      if (e.key === 'Enter' && !e.shiftKey && filteredCommands.length > 0) {
        const chosen = filteredCommands[selectedIndex] || filteredCommands[0];
        if (value.trim().toLowerCase() !== `/${chosen.name}`) {
          e.preventDefault();
          applyCommand(chosen);
          return;
        }
      }
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!disabled && value.trim()) {
        onSend();
      }
    }
  };

  return (
    <div className="relative border-t border-border/70 bg-card/80 p-3 dark:border-white/[0.08] dark:bg-[#091324]/90">
      <SyncyCommandPalette
        open={paletteOpen}
        query={value}
        commands={filteredCommands}
        selectedIndex={selectedIndex}
        onSelect={applyCommand}
        onHoverIndex={setSelectedIndex}
      />

      <div className="flex items-end gap-2 rounded-2xl border border-border/80 bg-background/90 px-3 py-2 focus-within:border-cyan-500/60 focus-within:ring-2 focus-within:ring-cyan-500/15 dark:border-white/10 dark:bg-white/[0.04] dark:focus-within:border-cyan-400/60">
        <textarea
          ref={textareaRef}
          rows={1}
          maxLength={1500}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          aria-label="Message Syncy"
          className="max-h-28 min-h-[24px] flex-1 resize-none bg-transparent py-0.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none disabled:opacity-60"
        />
        <Button
          type="button"
          size="icon"
          disabled={disabled || !value.trim()}
          onClick={onSend}
          aria-label="Send message"
          className="h-8 w-8 shrink-0 rounded-xl bg-cyan-500 text-slate-950 hover:bg-cyan-400 disabled:opacity-40"
        >
          <Send className="h-4 w-4" />
        </Button>
      </div>
      <div className="mt-1.5 flex items-center justify-between px-1 text-[10px] text-muted-foreground">
        <span>Enter to send · Type / for commands</span>
        {value.length > 1200 && <span>{value.length}/1500</span>}
      </div>
    </div>
  );
}
