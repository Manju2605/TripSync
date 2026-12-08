'use client';

import React, { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  Minus,
  X,
  Trash2,
  Maximize2,
  Minimize2,
  AlertCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import type {
  SyncyActionProposal,
  SyncyChatApiResponse,
  SyncyChatMessage,
  SyncyMood,
} from '@/lib/syncy/types';
import { SyncyAvatar } from '@/components/syncy/SyncyAvatar';
import { SyncyMessage } from '@/components/syncy/SyncyMessage';
import { SyncyTypingIndicator } from '@/components/syncy/SyncyTypingIndicator';
import { SyncySuggestions } from '@/components/syncy/SyncySuggestions';
import { SyncyInput } from '@/components/syncy/SyncyInput';
import { cn } from '@/lib/utils';

export const SYNCY_WELCOME_MESSAGE =
  "Hey! I'm Syncy, your personal travel buddy. Where are we going next?";

interface SyncyChatPanelProps {
  userId: string;
  currentRoute: string;
  onMinimize: () => void;
  onClose: () => void;
}

function createInitialMessages(): SyncyChatMessage[] {
  return [
    {
      id: 'syncy-welcome',
      role: 'assistant',
      content: SYNCY_WELCOME_MESSAGE,
      createdAt: new Date().toISOString(),
    },
  ];
}

export function SyncyChatPanel({
  userId,
  currentRoute,
  onMinimize,
  onClose,
}: SyncyChatPanelProps) {
  const prefersReduced = useReducedMotion();
  const storageKey = `syncy-chat-history:${userId}`;
  const scrollRef = useRef<HTMLDivElement>(null);
  const sendingRef = useRef(false);

  const [messages, setMessages] = useState<SyncyChatMessage[]>(createInitialMessages);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [mood, setMood] = useState<SyncyMood>('waving');
  const [providerNotice, setProviderNotice] = useState<string | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setMessages(parsed.slice(-40));
          setMood('idle');
          return;
        }
      }
    } catch {
      // Ignore storage read issues
    }
    const timer = setTimeout(() => setMood('idle'), 2600);
    return () => clearTimeout(timer);
  }, [storageKey]);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(messages.slice(-40)));
    } catch {
      // Ignore quota issues
    }
  }, [messages, storageKey]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading]);

  const sendMessage = async (overrideText?: string) => {
    const text = (overrideText ?? input).trim();
    if (!text || loading || sendingRef.current) return;

    sendingRef.current = true;
    setLoading(true);
    setMood('thinking');
    if (!overrideText) setInput('');

    const userMsg: SyncyChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: text,
      createdAt: new Date().toISOString(),
    };

    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 28000);

    try {
      const historyPayload = messages
        .filter((m) => !m.error && m.id !== 'syncy-welcome')
        .slice(-12)
        .map((m) => ({ role: m.role, content: m.content }));

      const res = await fetch('/api/syncy/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          history: historyPayload,
          currentRoute,
        }),
        signal: controller.signal,
      });

      const data = (await res.json()) as Partial<SyncyChatApiResponse> & { error?: string };

      if (!res.ok) {
        throw new Error(data.error || 'Syncy could not process that right now.');
      }

      if (data.notice) {
        setProviderNotice(data.notice);
      } else if (data.aiConfigured) {
        setProviderNotice(null);
      }

      const assistantMsg: SyncyChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: data.reply || 'All set!',
        createdAt: new Date().toISOString(),
        proposal: data.proposal,
        proposalStatus: data.proposal ? 'pending' : undefined,
        simulation: data.simulation,
        commandResult: data.commandResult,
      };

      setMessages((prev) => [...prev, assistantMsg]);
      setMood(data.proposal ? 'celebrating' : 'idle');
      if (data.proposal) {
        setTimeout(() => setMood('idle'), 2200);
      }
    } catch (err: unknown) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      const errText = isAbort
        ? 'That took a bit too long. Please check your connection and try again.'
        : err instanceof Error
          ? err.message
          : 'Something went wrong talking to Syncy.';

      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          content: errText,
          createdAt: new Date().toISOString(),
          error: true,
        },
      ]);
      setMood('idle');
    } finally {
      clearTimeout(timeout);
      setLoading(false);
      sendingRef.current = false;
    }
  };

  const handleConfirmProposal = async (
    messageId: string,
    updatedProposal: SyncyActionProposal
  ): Promise<{ ok: boolean; message: string; link?: string }> => {
    const res = await fetch('/api/syncy/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: updatedProposal.type,
        data: updatedProposal.data,
      }),
    });

    const data = (await res.json()) as {
      ok?: boolean;
      message?: string;
      error?: string;
      link?: string;
    };

    if (!res.ok || !data.ok) {
      const errMsg = data.error || 'Could not complete that action.';
      toast.error(errMsg);
      return { ok: false, message: errMsg };
    }

    const successMsg = data.message || 'Done!';
    setMessages((prev) =>
      prev.map((m) =>
        m.id === messageId
          ? {
              ...m,
              proposal: updatedProposal,
              proposalStatus: 'confirmed',
              proposalResultMessage: successMsg,
            }
          : m
      )
    );
    setMood('celebrating');
    setTimeout(() => setMood('idle'), 2200);
    toast.success(successMsg);
    return { ok: true, message: successMsg, link: data.link };
  };

  const handleCancelProposal = (messageId: string) => {
    setMessages((prev) =>
      prev.map((m) => (m.id === messageId ? { ...m, proposalStatus: 'cancelled' } : m))
    );
  };

  const handleClear = () => {
    const fresh = createInitialMessages();
    setMessages(fresh);
    setMood('waving');
    setTimeout(() => setMood('idle'), 2000);
    try {
      localStorage.setItem(storageKey, JSON.stringify(fresh));
    } catch {
      // Ignore
    }
  };

  return (
    <motion.section
      initial={prefersReduced ? false : { opacity: 0, y: 18, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={prefersReduced ? undefined : { opacity: 0, y: 14, scale: 0.96 }}
      transition={{ duration: 0.2, ease: 'easeOut' }}
      aria-label="Syncy AI Travel Companion"
      className={cn(
        'fixed bottom-20 right-3 z-50 flex flex-col overflow-hidden rounded-2xl border border-border/80 bg-card shadow-2xl lg:bottom-[68px] lg:right-6 dark:border-white/15 dark:bg-[#091325]',
        expanded
          ? 'left-3 h-[76vh] max-h-[calc(100vh-6.5rem)] sm:left-auto sm:h-[640px] sm:w-[460px]'
          : 'left-3 h-[70vh] max-h-[min(560px,calc(100vh-6.5rem))] sm:left-auto sm:w-[390px]'
      )}
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-border/70 bg-gradient-to-r from-sky-500/10 via-cyan-500/10 to-transparent px-3.5 py-2.5 dark:border-white/[0.08]">
        <div className="flex items-center gap-2.5">
          <div className="relative">
            <SyncyAvatar size={38} mood={mood} />
            <span
              className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-card bg-emerald-500 dark:border-[#091325]"
              aria-hidden="true"
            />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <h2 className="text-sm font-bold tracking-tight">Syncy</h2>
              <span className="rounded-full bg-cyan-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-700 dark:text-cyan-300">
                Travel Buddy
              </span>
            </div>
            <p className="text-[11px] text-emerald-600 dark:text-emerald-400">
              Online · TripSync AI
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleClear}
            title="Clear conversation"
            aria-label="Clear conversation"
            className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground dark:hover:bg-white/[0.08]"
          >
            <Trash2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            title={expanded ? 'Compact view' : 'Expand chat'}
            aria-label={expanded ? 'Compact view' : 'Expand chat'}
            className="hidden rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:inline-flex dark:hover:bg-white/[0.08]"
          >
            {expanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={onMinimize}
            title="Minimize"
            aria-label="Minimize Syncy"
            className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground dark:hover:bg-white/[0.08]"
          >
            <Minus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Close"
            aria-label="Close Syncy"
            className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground dark:hover:bg-white/[0.08]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Optional Configuration / Provider Notice */}
      {providerNotice && (
        <div className="flex items-center gap-2 border-b border-amber-500/20 bg-amber-500/10 px-3.5 py-1.5 text-[11px] text-amber-700 dark:text-amber-300">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{providerNotice}</span>
        </div>
      )}

      {/* Messages Feed */}
      <div
        ref={scrollRef}
        className="flex-1 space-y-3.5 overflow-y-auto px-3.5 py-3.5"
      >
        {messages.map((msg) => (
          <SyncyMessage
            key={msg.id}
            message={msg}
            onConfirmProposal={handleConfirmProposal}
            onCancelProposal={handleCancelProposal}
          />
        ))}

        {loading && <SyncyTypingIndicator />}

        {messages.length <= 2 && !loading && (
          <div className="pt-1">
            <SyncySuggestions onSelect={(p) => sendMessage(p)} disabled={loading} />
          </div>
        )}
      </div>

      {/* Quick chips bar when conversation is active */}
      {messages.length > 2 && (
        <div className="border-t border-border/50 px-3 py-1.5 dark:border-white/[0.06]">
          <div className="flex gap-1.5 overflow-x-auto pb-0.5">
            {[
              'Show my upcoming trips.',
              'How much have I spent?',
              'Optimize my trip budget.',
            ].map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={loading}
                onClick={() => sendMessage(chip)}
                className="shrink-0 rounded-full border border-border/70 bg-muted/40 px-2.5 py-0.5 text-[10px] font-medium text-muted-foreground transition-colors hover:border-cyan-500/40 hover:text-foreground disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.04]"
              >
                {chip}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Input */}
      <SyncyInput
        value={input}
        onChange={setInput}
        onSend={() => sendMessage()}
        disabled={loading}
      />
    </motion.section>
  );
}
