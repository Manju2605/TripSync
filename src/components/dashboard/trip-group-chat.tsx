'use client';

import React, { useEffect, useState, useRef, useCallback } from 'react';
import { format } from 'date-fns';
import { MessageCircle, Send, Sparkles, MapPin, Clock, Utensils } from 'lucide-react';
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

export function TripGroupChat({ trips }: { trips: TripWithMembers[] }) {
  const { user, profile } = useAuth();
  const [selectedTripId, setSelectedTripId] = useState<string>('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [dbAvailable, setDbAvailable] = useState(true);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const channelRef = useRef<any>(null);

  useEffect(() => {
    if (!selectedTripId && trips.length > 0) {
      setSelectedTripId(trips[0].id);
    }
  }, [trips, selectedTripId]);

  const scrollToBottom = () => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const loadMessages = useCallback(async (tripId: string) => {
    if (!tripId || !isSupabaseConfigured()) return;
    const supabase = createClient();
    const { data, error } = await supabase
      .from('trip_messages')
      .select('*, profile:profiles!trip_messages_user_id_fkey(full_name, avatar_url)')
      .eq('trip_id', tripId)
      .order('created_at', { ascending: true })
      .limit(80);

    if (error) {
      // Fallback to local cache + Realtime Broadcast if 002_trip_messages.sql hasn't been run yet
      setDbAvailable(false);
      try {
        const cached = localStorage.getItem(`tripsync_chat_${tripId}`);
        if (cached) setMessages(JSON.parse(cached));
        else setMessages([]);
      } catch {
        setMessages([]);
      }
      return;
    }

    setDbAvailable(true);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const formatted: ChatMessage[] = (data || []).map((row: any) => ({
      id: row.id,
      trip_id: row.trip_id,
      user_id: row.user_id,
      sender_name: row.profile?.full_name || 'Member',
      sender_avatar: row.profile?.avatar_url || null,
      message: row.message,
      message_type: row.message_type || 'text',
      created_at: row.created_at,
    }));
    setMessages(formatted);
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
        setMessages((prev) => {
          if (prev.some((m) => m.id === incoming.id)) return prev;
          const next = [...prev, incoming];
          try {
            localStorage.setItem(`tripsync_chat_${selectedTripId}`, JSON.stringify(next.slice(-80)));
          } catch {
            // Ignore storage quota
          }
          return next;
        });
      })
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'trip_messages',
          filter: `trip_id=eq.${selectedTripId}`,
        },
        () => {
          loadMessages(selectedTripId);
        }
      )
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
    const newMsg: ChatMessage = {
      id: msgId,
      trip_id: selectedTripId,
      user_id: user.id,
      sender_name: profile?.full_name || 'You',
      sender_avatar: profile?.avatar_url || null,
      message: text,
      message_type: text.startsWith('📍') || text.startsWith('🚗') ? 'plan' : 'text',
      created_at: new Date().toISOString(),
    };

    if (!overrideText) setInput('');

    // Optimistic update + Realtime Broadcast for instant WhatsApp-like delivery
    setMessages((prev) => {
      const next = [...prev, newMsg];
      try {
        localStorage.setItem(`tripsync_chat_${selectedTripId}`, JSON.stringify(next.slice(-80)));
      } catch {
        // Ignore
      }
      return next;
    });

    channelRef.current?.send({
      type: 'broadcast',
      event: 'new-message',
      payload: newMsg,
    });

    if (dbAvailable) {
      const supabase = createClient();
      await supabase.from('trip_messages').insert({
        id: msgId,
        trip_id: selectedTripId,
        user_id: user.id,
        message: text,
        message_type: newMsg.message_type,
      });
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
              Share sudden plans, meeting spots &amp; updates with your trip crew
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
        <div className="h-80 space-y-3 overflow-y-auto bg-muted/20 p-4">
          {messages.length === 0 ? (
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
