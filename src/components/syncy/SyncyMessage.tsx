'use client';

import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { format } from 'date-fns';
import type { SyncyActionProposal, SyncyChatMessage } from '@/lib/syncy/types';
import { SyncyAvatar } from '@/components/syncy/SyncyAvatar';
import { SyncyActionCard } from '@/components/syncy/SyncyActionCard';
import { SyncySimulatorCard } from '@/components/syncy/SyncySimulatorCard';
import { SyncyCommandCard } from '@/components/syncy/SyncyCommandCard';
import { cn } from '@/lib/utils';

interface SyncyMessageProps {
  message: SyncyChatMessage;
  onConfirmProposal: (
    messageId: string,
    proposal: SyncyActionProposal
  ) => Promise<{ ok: boolean; message: string; link?: string }>;
  onCancelProposal: (messageId: string) => void;
}

function renderFormattedText(text: string) {
  const lines = text.split('\n');
  return lines.map((line, idx) => {
    // Support simple **bold** spans cleanly without unsafe HTML injection
    const segments = line.split(/(\*\*[^*]+\*\*)/g);
    return (
      <React.Fragment key={idx}>
        {segments.map((seg, sIdx) => {
          if (seg.startsWith('**') && seg.endsWith('**') && seg.length > 4) {
            return (
              <strong key={sIdx} className="font-semibold">
                {seg.slice(2, -2)}
              </strong>
            );
          }
          return <React.Fragment key={sIdx}>{seg}</React.Fragment>;
        })}
        {idx < lines.length - 1 && <br />}
      </React.Fragment>
    );
  });
}

export function SyncyMessage({
  message,
  onConfirmProposal,
  onCancelProposal,
}: SyncyMessageProps) {
  const prefersReduced = useReducedMotion();
  const isUser = message.role === 'user';
  const timeLabel = (() => {
    try {
      return format(new Date(message.createdAt), 'h:mm a');
    } catch {
      return '';
    }
  })();

  return (
    <motion.div
      initial={prefersReduced ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
      className={cn('flex items-end gap-2', isUser ? 'justify-end' : 'justify-start')}
    >
      {!isUser && (
        <div className="shrink-0">
          <SyncyAvatar
            size={30}
            mood={message.proposalStatus === 'confirmed' ? 'celebrating' : 'idle'}
          />
        </div>
      )}

      <div className={cn('max-w-[84%] space-y-1', isUser && 'flex flex-col items-end')}>
        <div
          className={cn(
            'rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed',
            isUser
              ? 'rounded-br-md bg-sky-600 bg-gradient-to-br from-sky-600 to-cyan-600 text-white shadow-sm'
              : message.error
                ? 'rounded-bl-md border border-destructive/40 bg-destructive/10 text-destructive'
                : 'rounded-bl-md border border-border/70 bg-muted/60 text-foreground dark:border-white/10 dark:bg-white/[0.06]'
          )}
        >
          <div className="break-words">{renderFormattedText(message.content)}</div>

          {message.proposal && (
            <SyncyActionCard
              proposal={message.proposal}
              status={message.proposalStatus || 'pending'}
              resultMessage={message.proposalResultMessage}
              onConfirm={(updated) => onConfirmProposal(message.id, updated)}
              onCancel={() => onCancelProposal(message.id)}
            />
          )}

          {message.simulation && <SyncySimulatorCard initialScenario={message.simulation} />}

          {message.commandResult && <SyncyCommandCard result={message.commandResult} />}
        </div>

        {timeLabel && (
          <span className="px-1 text-[10px] text-muted-foreground">{timeLabel}</span>
        )}
      </div>
    </motion.div>
  );
}
