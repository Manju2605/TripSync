'use client';

import React, { useEffect, useState, useRef, useCallback } from 'react';
import { format } from 'date-fns';
import { MessageCircle, Send, Sparkles, MapPin, Clock, Utensils, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { useAuth } from '@/components/providers';
import { getInitials } from '@/lib/utils';
import type { TripWithMembers } from '@/types/database';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';

interface ChatMessage {
  id: string;
  trip_id: string;
  user_id: string;
  sender_name: string;
  sender_avatar?: string | null;
  message: string;
  message_type?: 'text' | 'plan' | 'location';
  created_at: string;
}

const QUICK_PLANS = [
  { label: 'Meetup', icon: MapPin, text: '📍 Sudden plan: Let’s meet at ' },
  { label: 'Leaving in 10m', icon: Clock, text: '🚗 Heads up! Leaving in 10 mins — get ready!' },
  { label: 'Food Stop', icon: Utensils, text: '🍔 Anyone up for a quick food stop right now?' },
];

export function TripGroupChat({
  trips,
  fullHeight = false,
}: {
  trips: TripWithMembers[];
  fullHeight?: boolean;
}) {
  const { user, profile } = useAuth();
  const [selectedTripId, setSelectedTripId] = useState<string>('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [input, setInput] = useState('');
  const bottomRef = useRef<HTMLDivElement | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const channelRef = useRef<any>(null);

  useEffect(() => {
    if (!selectedTripId && trips.length > 0) {
      setSelectedTripId(trips[0].id);
    }
  }, [trips, selectedTripId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const loadMessages = useCallback(async (tripId: string) => {
    if (!tripId || !isSupabaseConfigured()) return;
    setLoadingMsgs(true);
    try {
      const res = await fetch(`/api/chat?tripId=${encodeURIComponent(tripId)}`, {
        cache: 'no-store',
      });
      if (res.ok) {
        const data = await res.json();
        setMessages(data.messages || []);
      }
    } finally {
      setLoadingMsgs(false);
    }
  }, []);

  useEffect(() => {
    if (!selectedTripId || !isSupabaseConfigured()) return;
    loadMessages(selectedTripId);

    const supabase = createClient();
    const channel = supabase.channel(`trip-chat:${selectedTripId}`, {
      config: { broadcast: { self: false } },
    });
    channelRef.current = channel;

    channel
      .on('broadcast', { event: 'new-message' }, ({ payload }) => {
        if (!payload) return;
        const incoming = payload as ChatMessage;
        setMessages((prev) =>
          prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]
        );
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
      channelRef.current = null;
    };
  }, [selectedTripId, loadMessages]);

  const handleSend = async (e?: React.FormEvent, overrideText?: string) => {
    if (e) e.preventDefault();
    const text = (overrideText ?? input).trim();
    if (!text || !user || !selectedTripId) return;

    const msgId = crypto.randomUUID();
    const messageType = text.startsWith('📍') || text.startsWith('🚗') ? 'plan' : 'text';
    const optimisticMsg: ChatMessage = {
      id: msgId,
      trip_id: selectedTripId,
      user_id: user.id,
      sender_name: profile?.full_name || 'You',
      sender_avatar: profile?.avatar_url || null,
      message: text,
      message_type: messageType,
      created_at: new Date().toISOString(),
    };

    if (!overrideText) setInput('');
    setMessages((prev) => [...prev, optimisticMsg]);

    // Broadcast immediately for online members
    channelRef.current?.send({
      type: 'broadcast',
      event: 'new-message',
      payload: optimisticMsg,
    });

    // Persist on server so offline members see it whenever they open Group Chat
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: msgId,
        tripId: selectedTripId,
        message: text,
        messageType,
      }),
    });

    if (!res.ok) {
      toast.error('Message could not be saved to history.');
    }
  };

  if (trips.length === 0) return null;

  return (
    <Card className="flex flex-col overflow-hidden border-sky/30 shadow-sm">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b bg-muted/30 px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent/15 text-accent">
            <MessageCircle className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <CardTitle className="text-base">Trip Group Chat</CardTitle>
              <Badge variant="accent" className="gap-1 text-[10px]">
                <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" /> Live
              </Badge>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Persistent trip chat — share sudden plans &amp; updates anytime
            </p>
          </div>
        </div>

        <select
          value={selectedTripId}
          onChange={(e) => setSelectedTripId(e.target.value)}
          className="h-9 rounded-lg border border-input bg-background px-3 text-xs font-medium"
          aria-label="Select trip chat"
        >
          {trips.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </CardHeader>

      <CardContent className="flex flex-col p-0">
        {/* Messages Feed */}
        <div
          className={`${
            fullHeight ? 'h-[480px]' : 'h-80'
          } space-y-3 overflow-y-auto bg-muted/20 p-4`}
        >
          {loadingMsgs ? (
            <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading messages...
            </div>
          ) : messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <Sparkles className="mb-2 h-7 w-7 text-sky/70" />
              <p className="text-sm font-medium text-foreground">No messages yet</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Drop a message or tap a quick plan below to coordinate with your group!
              </p>
            </div>
          ) : (
            messages.map((msg) => {
              const isMe = msg.user_id === user?.id;
              return (
                <div
                  key={msg.id}
                  className={`flex items-end gap-2 ${isMe ? 'justify-end' : 'justify-start'}`}
                >
                  {!isMe && (
                    <Avatar className="h-7 w-7 shrink-0">
                      <AvatarImage src={msg.sender_avatar ?? undefined} />
                      <AvatarFallback className="text-[10px]">
                        {getInitials(msg.sender_name)}
                      </AvatarFallback>
                    </Avatar>
                  )}

                  <div
                    className={`max-w-[78%] rounded-2xl px-3.5 py-2 shadow-sm ${
                      isMe
                        ? 'rounded-br-sm bg-primary text-primary-foreground'
                        : 'rounded-bl-sm border bg-card text-foreground'
                    }`}
                  >
                    {!isMe && (
                      <p className="mb-0.5 text-[10px] font-semibold text-sky-600 dark:text-sky">
                        {msg.sender_name}
                      </p>
                    )}
                    <p className="whitespace-pre-wrap break-words text-sm leading-snug">
                      {msg.message}
                    </p>
                    <p
                      className={`mt-1 text-right text-[10px] ${
                        isMe ? 'text-primary-foreground/70' : 'text-muted-foreground'
                      }`}
                    >
                      {format(new Date(msg.created_at), 'HH:mm')}
                    </p>
                  </div>
                </div>
              );
            })
          )}
          <div ref={bottomRef} />
        </div>

        {/* Quick Sudden Plan Pills */}
        <div className="flex flex-wrap gap-1.5 border-t bg-card px-4 pt-2.5">
          {QUICK_PLANS.map((qp) => {
            const Icon = qp.icon;
            return (
              <button
                key={qp.label}
                type="button"
                onClick={() => {
                  if (qp.text.endsWith(' ')) {
                    setInput(qp.text);
                  } else {
                    handleSend(undefined, qp.text);
                  }
                }}
                className="inline-flex items-center gap-1 rounded-full border bg-muted/50 px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <Icon className="h-3 w-3 text-accent" />
                {qp.label}
              </button>
            );
          })}
        </div>

        {/* Input Bar */}
        <form onSubmit={handleSend} className="flex items-center gap-2 bg-card p-3">
          <Input
            placeholder="Message your trip group or share a sudden plan..."
            value={input}
            onChange={(e) => setInput(e.target.value)}
            className="flex-1 rounded-full"
          />
          <Button
            type="submit"
            size="icon"
            className="h-10 w-10 shrink-0 rounded-full"
            disabled={!input.trim()}
            aria-label="Send message"
          >
            <Send className="h-4 w-4" />
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
