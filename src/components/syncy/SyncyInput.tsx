'use client';

import React, { useRef } from 'react';
import { Send } from 'lucide-react';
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
  placeholder = 'Ask Syncy about trips, expenses, or plans...',
}: SyncyInputProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!disabled && value.trim()) {
        onSend();
      }
    }
  };

  return (
    <div className="border-t border-border/70 bg-card/80 p-3 dark:border-white/[0.08] dark:bg-[#091324]/90">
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
        <span>Enter to send · Shift+Enter for new line</span>
        {value.length > 1200 && <span>{value.length}/1500</span>}
      </div>
    </div>
  );
}
