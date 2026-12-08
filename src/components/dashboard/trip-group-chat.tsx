'use client';

import React, { useEffect, useState, useRef, useCallback, useMemo, memo } from 'react';
import { format } from 'date-fns';
import {
  MessageCircle,
  Send,
  Sparkles,
  MapPin,
  Clock,
  Utensils,
  Smile,
  ListChecks,
  Pencil,
  Check,
  CheckCheck,
  Plus,
  X,
  RefreshCw,
} from 'lucide-react';
import { toast } from 'sonner';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { useAuth } from '@/components/providers';
import { getInitials } from '@/lib/utils';
import type { TripWithMembers } from '@/types/database';
import type { PollData, StoredChatMessage } from '@/app/api/chat/route';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Skeleton } from '@/components/ui/skeleton';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

const QUICK_PLANS = [
  { label: 'Meetup', icon: MapPin, text: '📍 Sudden plan: Let’s meet at ' },
  { label: 'Leaving in 10m', icon: Clock, text: '🚗 Heads up! Leaving in 10 mins — get ready!' },
  { label: 'Food Stop', icon: Utensils, text: '🍔 Anyone up for a quick food stop right now?' },
];

const QUICK_REACTIONS = ['👍', '❤️', '😂', '😍', '🥳', '🔥', '😮', '🙏'];

const EMOJI_CATEGORIES = [
  {
    id: 'smileys',
    label: 'Smileys',
    icon: '😀',
    emojis: [
      '😀', '😃', '😄', '😁', '😆', '😅', '😂', '🤣', '😊', '😇',
      '🙂', '🙃', '😉', '😌', '😍', '🥰', '😘', '😗', '😙', '😚',
      '😋', '😛', '😝', '😜', '🤪', '🤨', '🧐', '🤓', '😎', '🤩',
      '🥳', '😏', '😒', '😞', '😔', '😟', '😕', '🙁', '☹️', '😣',
      '😖', '😫', '😩', '🥺', '😢', '😭', '😤', '😠', '😡', '🤯',
      '😳', '🥵', '🥶', '😱', '😨', '🤔', '🤭', '🤫', '😶', '😐',
      '😑', '😬', '🙄', '😯', '😴', '🤤', '😪', '😵', '🤢', '🤧',
    ],
  },
  {
    id: 'hearts',
    label: 'Hearts & Hands',
    icon: '❤️',
    emojis: [
      '👍', '👎', '👏', '🙌', '👐', '🤲', '🤝', '🙏', '✌️', '🤞',
      '🤟', '🤘', '👌', '🤌', '🤏', '👈', '👉', '👆', '👇', '☝️',
      '💪', '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '🤎',
      '💔', '❤️‍🔥', '💕', '💞', '💓', '💗', '💖', '💘', '💝', '🫶',
    ],
  },
  {
    id: 'travel',
    label: 'Travel',
    icon: '✈️',
    emojis: [
      '✈️', '🛫', '🛬', '🚀', '🚆', '🚄', '🚇', '🚌', '🚕', '🚗',
      '🚙', '🚐', '🏍️', '🚲', '⛵', '🚢', '🗺️', '📍', '🧭', '🏔️',
      '⛰️', '🌋', '🏕️', '🏖️', '🏝️', '🏜️', '🏞️', '🏟️', '🏛️', '🛕',
      '🕌', '⛪', '🏨', '🏰', '🗼', '🗽', '🎡', '🎢', '🌅', '🌄',
    ],
  },
  {
    id: 'food',
    label: 'Food',
    icon: '🍔',
    emojis: [
      '🍔', '🍕', '🌮', '🌯', '🥪', '🍜', '🍝', '🍛', '🍣', '🍱',
      '🥟', '🍤', '🍦', '🍩', '🍪', '🎂', '🍰', '🧁', '🍫', '🍿',
      '☕', '🍵', '🧃', '🥤', '🍺', '🍻', '🥂', '🍷', '🍹', '🥥',
    ],
  },
  {
    id: 'party',
    label: 'Party',
    icon: '🎉',
    emojis: [
      '🔥', '✨', '⭐', '🌟', '💫', '🎉', '🎊', '🎈', '🎁', '🏆',
      '🥇', '🎯', '🎵', '🎶', '📸', '🎥', '🎒', '🧳', '🕶️', '⛱️',
    ],
  },
];

function mergeMessages(
  incoming: StoredChatMessage[],
  current: StoredChatMessage[],
  pendingIds: Set<string>
): StoredChatMessage[] {
  const byId = new Map<string, StoredChatMessage>();
  for (const m of incoming) {
    byId.set(m.id, m);
  }
  for (const m of current) {
    if (pendingIds.has(m.id) && !byId.has(m.id)) {
      byId.set(m.id, m);
    }
  }
  return Array.from(byId.values()).sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  );
}

interface ChatMessageBubbleProps {
  msg: StoredChatMessage;
  isMe: boolean;
  currentUserId?: string;
  otherMemberCount: number;
  isEditing: boolean;
  editText: string;
  onEditTextChange: (val: string) => void;
  onStartEdit: (msg: StoredChatMessage) => void;
  onSaveEdit: (id: string) => void;
  onCancelEdit: () => void;
  onVote: (msgId: string, optionId: string) => void;
  onReact: (msgId: string, emoji: string) => void;
  onOpenInfo: (msg: StoredChatMessage) => void;
}

const ChatMessageBubble = memo(function ChatMessageBubble({
  msg,
  isMe,
  currentUserId,
  otherMemberCount,
  isEditing,
  editText,
  onEditTextChange,
  onStartEdit,
  onSaveEdit,
  onCancelEdit,
  onVote,
  onReact,
  onOpenInfo,
}: ChatMessageBubbleProps) {
  const [reactOpen, setReactOpen] = useState(false);

  const seenByOthers = (msg.read_by || []).filter((r) => r.user_id !== msg.user_id);
  const seenCount = seenByOthers.length;
  const isAllRead = otherMemberCount > 0 && seenCount >= otherMemberCount;
  const isPartiallyRead = seenCount > 0 && !isAllRead;

  const readLabel = isAllRead
    ? 'All read'
    : isPartiallyRead
      ? `${seenCount} ${seenCount === 1 ? 'person has' : 'people have'} read`
      : 'unread';

  const reactionEntries = Object.entries(msg.reactions || {}).filter(
    ([, users]) => Array.isArray(users) && users.length > 0
  );

  return (
    <div
      className={`group flex items-end gap-2 ${isMe ? 'justify-end' : 'justify-start'}`}
    >
      {!isMe && (
        <Avatar className="h-7 w-7 shrink-0 shadow-sm">
          <AvatarImage src={msg.sender_avatar ?? undefined} />
          <AvatarFallback className="text-[10px]">
            {getInitials(msg.sender_name)}
          </AvatarFallback>
        </Avatar>
      )}

      {/* WhatsApp-style side read status label (matching reference image) */}
      {isMe && (
        <button
          type="button"
          onClick={() => onOpenInfo(msg)}
          className={`mb-1 hidden shrink-0 text-[10px] font-medium transition-opacity hover:underline sm:inline-block ${
            seenCount > 0
              ? 'text-sky-600 dark:text-sky-400'
              : 'text-muted-foreground/80'
          }`}
          title="View read receipts"
        >
          {readLabel}
        </button>
      )}

      <div className="relative max-w-[82%] sm:max-w-[74%]">
        {/* Hover Quick Reaction Trigger */}
        <div
          className={`absolute -top-3 z-10 flex items-center gap-0.5 rounded-full border bg-card px-1.5 py-0.5 shadow-md transition-opacity ${
            reactOpen ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
          } ${isMe ? 'right-2' : 'left-2'}`}
        >
          {QUICK_REACTIONS.slice(0, reactOpen ? 8 : 4).map((em) => (
            <button
              key={em}
              type="button"
              onClick={() => {
                onReact(msg.id, em);
                setReactOpen(false);
              }}
              className="rounded-full p-0.5 text-xs transition-transform hover:scale-125"
              title={`React ${em}`}
            >
              {em}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setReactOpen((o) => !o)}
            className="rounded-full px-1 text-[10px] font-semibold text-muted-foreground hover:text-foreground"
            title="More reactions"
          >
            {reactOpen ? '−' : '+'}
          </button>
        </div>

        <div
          className={`rounded-2xl px-3.5 py-2 shadow-sm ${
            isMe
              ? 'rounded-br-sm bg-[#d9fdd3] text-slate-900 dark:bg-[#005c4b] dark:text-white'
              : 'rounded-bl-sm border border-border/50 bg-white text-slate-900 dark:border-white/10 dark:bg-[#202c33] dark:text-slate-100'
          }`}
        >
          {!isMe && (
            <p className="mb-0.5 text-[11px] font-semibold text-sky-600 dark:text-sky-400">
              {msg.sender_name}
            </p>
          )}

          {/* Poll Card vs Text Message */}
          {msg.message_type === 'poll' && msg.poll ? (
            <div className="min-w-[230px] space-y-2.5">
              <div>
                <p className="text-sm font-semibold">{msg.poll.question}</p>
                <p className="text-[10px] opacity-75">
                  {msg.poll.allowMultiple ? 'Select one or more' : 'Select one'}
                </p>
              </div>

              <div className="space-y-1.5">
                {msg.poll.options.map((opt) => {
                  const totalVotes = msg.poll!.options.reduce(
                    (sum, o) => sum + o.votes.length,
                    0
                  );
                  const pct =
                    totalVotes > 0 ? Math.round((opt.votes.length / totalVotes) * 100) : 0;
                  const votedByMe = currentUserId ? opt.votes.includes(currentUserId) : false;

                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onVote(msg.id, opt.id)}
                      className={`relative w-full overflow-hidden rounded-lg border px-3 py-2 text-left text-xs transition-all ${
                        votedByMe
                          ? 'border-sky-500 bg-sky-500/15 font-semibold'
                          : 'border-black/10 bg-black/5 hover:bg-black/10 dark:border-white/15 dark:bg-white/5 dark:hover:bg-white/10'
                      }`}
                    >
                      <div
                        className="absolute inset-y-0 left-0 bg-sky-500/20 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                      <div className="relative flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5">
                          {votedByMe && <Check className="h-3.5 w-3.5 text-sky-500" />}
                          {opt.text}
                        </span>
                        <span className="font-mono text-[11px]">
                          {opt.votes.length} ({pct}%)
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : isEditing ? (
            <div className="flex items-center gap-1.5">
              <Input
                value={editText}
                onChange={(e) => onEditTextChange(e.target.value)}
                className="h-8 bg-background text-xs text-foreground"
                autoFocus
              />
              <Button
                size="icon"
                variant="accent"
                className="h-8 w-8 shrink-0"
                onClick={() => onSaveEdit(msg.id)}
              >
                <Check className="h-3.5 w-3.5" />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="h-8 w-8 shrink-0"
                onClick={onCancelEdit}
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </div>
          ) : (
            <p className="whitespace-pre-wrap break-words text-[13.5px] leading-snug">
              {msg.message}
            </p>
          )}

          {/* Emoji Reaction Chips (with reactor names, matching reference image) */}
          {reactionEntries.length > 0 && (
            <div className="mt-1.5 flex flex-wrap gap-1">
              {reactionEntries.map(([emoji, users]) => {
                const iReacted = currentUserId
                  ? users.some((u) => u.user_id === currentUserId)
                  : false;
                const label =
                  users.length === 1
                    ? users[0].name.split(' ')[0]
                    : `${users[0].name.split(' ')[0]} +${users.length - 1}`;
                return (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => onReact(msg.id, emoji)}
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                      iReacted
                        ? 'border-sky-500/50 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                        : 'border-black/10 bg-black/5 text-slate-700 hover:bg-black/10 dark:border-white/15 dark:bg-white/10 dark:text-slate-200'
                    }`}
                    title={users.map((u) => u.name).join(', ')}
                  >
                    <span>{emoji}</span>
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Timestamp, Edited, WhatsApp Ticks & Mobile Read Status */}
          <div className="mt-1 flex items-center justify-end gap-1.5 text-[10px] opacity-75">
            {msg.edited_at && <span className="italic">(edited)</span>}
            {isMe && (
              <button
                type="button"
                onClick={() => onOpenInfo(msg)}
                className="sm:hidden underline decoration-dotted"
              >
                {readLabel}
              </button>
            )}
            <span>{format(new Date(msg.created_at), 'HH:mm')}</span>

            {isMe && msg.message_type !== 'poll' && !isEditing && (
              <button
                type="button"
                onClick={() => onStartEdit(msg)}
                className="opacity-70 hover:opacity-100"
                title="Edit message"
              >
                <Pencil className="h-3 w-3" />
              </button>
            )}

            {isMe && (
              <button
                type="button"
                onClick={() => onOpenInfo(msg)}
                className="inline-flex items-center hover:opacity-100"
                title={readLabel}
              >
                {seenCount > 0 ? (
                  <CheckCheck className="h-3.5 w-3.5 text-sky-500" />
                ) : (
                  <Check className="h-3.5 w-3.5 opacity-70" />
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
});

export function TripGroupChat({
  trips,
  fullHeight = false,
}: {
  trips: TripWithMembers[];
  fullHeight?: boolean;
}) {
  const { user, profile } = useAuth();
  const [selectedTripId, setSelectedTripId] = useState<string>('');
  const [messages, setMessages] = useState<StoredChatMessage[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [input, setInput] = useState('');

  // Emoji Picker
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [emojiTab, setEmojiTab] = useState(EMOJI_CATEGORIES[0].id);

  // Edit Message
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');

  // Poll Modal
  const [pollOpen, setPollOpen] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState(['', '']);
  const [pollMulti, setPollMulti] = useState(false);

  // Message Info Modal (Read receipts)
  const [infoMsg, setInfoMsg] = useState<StoredChatMessage | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const channelRef = useRef<any>(null);
  const pendingIdsRef = useRef<Set<string>>(new Set());
  const sendQueueRef = useRef<Promise<void>>(Promise.resolve());
  const initialScrollDoneRef = useRef(false);

  useEffect(() => {
    if (!selectedTripId && trips.length > 0) {
      setSelectedTripId(trips[0].id);
    }
  }, [trips, selectedTripId]);

  const currentTrip = useMemo(
    () => trips.find((t) => t.id === selectedTripId),
    [trips, selectedTripId]
  );
  const otherMemberCount = Math.max(0, (currentTrip?.member_count || 1) - 1);

  useEffect(() => {
    if (messages.length === 0) return;
    bottomRef.current?.scrollIntoView({
      behavior: initialScrollDoneRef.current ? 'smooth' : 'auto',
    });
    initialScrollDoneRef.current = true;
  }, [messages.length]);

  const saveCache = useCallback((tripId: string, list: StoredChatMessage[]) => {
    try {
      localStorage.setItem(`tripsync_chat_${tripId}`, JSON.stringify(list));
    } catch {
      // Ignore quota errors
    }
  }, []);

  const markAllSeen = useCallback(
    async (tripId: string) => {
      if (!user || !tripId) return;
      const res = await fetch('/api/chat', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'mark-seen', tripId }),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.messages)) {
          const serverMap = new Map<string, StoredChatMessage>(
            (data.messages as StoredChatMessage[]).map((m) => [m.id, m])
          );
          setMessages((prev) => {
            const merged = mergeMessages(
              data.messages as StoredChatMessage[],
              prev.map((m) => serverMap.get(m.id) || m),
              pendingIdsRef.current
            );
            saveCache(tripId, merged);
            return merged;
          });
        }
        channelRef.current?.send({
          type: 'broadcast',
          event: 'messages-seen',
          payload: {
            readerId: user.id,
            readerName: profile?.full_name || 'Member',
            seenAt: new Date().toISOString(),
          },
        });
      }
    },
    [user, profile?.full_name, saveCache]
  );

  // Debounced mark-seen effect whenever unseen incoming messages appear
  useEffect(() => {
    if (!user || !selectedTripId) return;
    const hasUnseen = messages.some(
      (m) => m.user_id !== user.id && !m.read_by?.some((r) => r.user_id === user.id)
    );
    if (!hasUnseen) return;

    const timer = window.setTimeout(() => {
      void markAllSeen(selectedTripId);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [messages, user, selectedTripId, markAllSeen]);

  const loadMessages = useCallback(
    async (tripId: string, silent = false) => {
      if (!tripId || !isSupabaseConfigured()) return;

      let hadCache = false;
      if (!silent) {
        try {
          const cached = localStorage.getItem(`tripsync_chat_${tripId}`);
          if (cached) {
            const parsed = JSON.parse(cached);
            if (Array.isArray(parsed) && parsed.length > 0) {
              setMessages(parsed);
              hadCache = true;
            }
          }
        } catch {
          // Ignore
        }
        if (!hadCache) setLoadingMsgs(true);
      }

      try {
        const res = await fetch(`/api/chat?tripId=${encodeURIComponent(tripId)}&_t=${Date.now()}`, {
          cache: 'no-store',
        });
        if (res.ok) {
          const data = await res.json();
          const list: StoredChatMessage[] = data.messages || [];
          setMessages((prev) => {
            const merged = mergeMessages(list, prev, pendingIdsRef.current);
            saveCache(tripId, merged);
            return merged;
          });
        }
      } finally {
        if (!silent) setLoadingMsgs(false);
      }
    },
    [saveCache]
  );

  useEffect(() => {
    if (!selectedTripId || !isSupabaseConfigured()) return;
    initialScrollDoneRef.current = false;
    loadMessages(selectedTripId);

    const supabase = createClient();
    const channel = supabase.channel(`trip-chat:${selectedTripId}`, {
      config: { broadcast: { self: false } },
    });
    channelRef.current = channel;

    channel
      .on('broadcast', { event: 'new-message' }, ({ payload }) => {
        if (!payload) return;
        const incoming = payload as StoredChatMessage;
        setMessages((prev) => {
          if (prev.some((m) => m.id === incoming.id)) return prev;
          const next = mergeMessages([incoming], prev, new Set(prev.map((m) => m.id)));
          saveCache(selectedTripId, next);
          return next;
        });
      })
      .on('broadcast', { event: 'update-message' }, ({ payload }) => {
        if (!payload) return;
        const updated = payload as StoredChatMessage;
        setMessages((prev) => {
          const next = prev.map((m) => (m.id === updated.id ? updated : m));
          saveCache(selectedTripId, next);
          return next;
        });
      })
      .on('broadcast', { event: 'messages-seen' }, ({ payload }) => {
        if (!payload?.readerId) return;
        setMessages((prev) =>
          prev.map((m) => {
            if (
              m.user_id !== payload.readerId &&
              !m.read_by?.some((r) => r.user_id === payload.readerId)
            ) {
              return {
                ...m,
                read_by: [
                  ...(m.read_by || []),
                  {
                    user_id: payload.readerId,
                    name: payload.readerName || 'Member',
                    seen_at: payload.seenAt || new Date().toISOString(),
                  },
                ],
              };
            }
            return m;
          })
        );
      })
      .subscribe();

    // Background sync safety net every 8s when visible + on window focus
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadMessages(selectedTripId, true);
      }
    }, 8000);
    const onFocus = () => void loadMessages(selectedTripId, true);
    window.addEventListener('focus', onFocus);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', onFocus);
      supabase.removeChannel(channel);
      channelRef.current = null;
    };
  }, [selectedTripId, loadMessages, saveCache]);

  const enqueuePersist = useCallback(
    (msgId: string, body: Record<string, unknown>) => {
      pendingIdsRef.current.add(msgId);
      sendQueueRef.current = sendQueueRef.current.then(async () => {
        try {
          const res = await fetch('/api/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          });
          if (!res.ok) {
            toast.error('Message could not be saved.');
          }
        } catch {
          toast.error('Network error while saving message.');
        } finally {
          pendingIdsRef.current.delete(msgId);
        }
      });
    },
    []
  );

  const handleSend = (e?: React.FormEvent, overrideText?: string) => {
    if (e) e.preventDefault();
    const text = (overrideText ?? input).trim();
    if (!text || !user || !selectedTripId) return;

    const msgId = crypto.randomUUID();
    const messageType = text.startsWith('📍') || text.startsWith('🚗') ? 'plan' : 'text';
    const optimisticMsg: StoredChatMessage = {
      id: msgId,
      trip_id: selectedTripId,
      user_id: user.id,
      sender_name: profile?.full_name || 'You',
      sender_avatar: profile?.avatar_url || null,
      message: text,
      message_type: messageType,
      reactions: {},
      read_by: [],
      created_at: new Date().toISOString(),
    };

    if (!overrideText) setInput('');
    setEmojiOpen(false);
    setMessages((prev) => {
      const next = [...prev, optimisticMsg];
      saveCache(selectedTripId, next);
      return next;
    });

    channelRef.current?.send({
      type: 'broadcast',
      event: 'new-message',
      payload: optimisticMsg,
    });

    enqueuePersist(msgId, {
      id: msgId,
      tripId: selectedTripId,
      message: text,
      messageType,
    });
  };

  const handleCreatePoll = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !selectedTripId) return;
    const cleanOptions = pollOptions.map((o) => o.trim()).filter(Boolean);
    if (!pollQuestion.trim() || cleanOptions.length < 2) {
      toast.error('Enter a question and at least 2 poll options.');
      return;
    }

    const msgId = crypto.randomUUID();
    const poll: PollData = {
      question: pollQuestion.trim(),
      allowMultiple: pollMulti,
      options: cleanOptions.map((text, idx) => ({
        id: `opt-${idx}-${Date.now()}`,
        text,
        votes: [],
      })),
    };

    const optimisticMsg: StoredChatMessage = {
      id: msgId,
      trip_id: selectedTripId,
      user_id: user.id,
      sender_name: profile?.full_name || 'You',
      sender_avatar: profile?.avatar_url || null,
      message: poll.question,
      message_type: 'poll',
      poll,
      reactions: {},
      read_by: [],
      created_at: new Date().toISOString(),
    };

    setMessages((prev) => {
      const next = [...prev, optimisticMsg];
      saveCache(selectedTripId, next);
      return next;
    });
    setPollOpen(false);
    setPollQuestion('');
    setPollOptions(['', '']);
    setPollMulti(false);

    channelRef.current?.send({
      type: 'broadcast',
      event: 'new-message',
      payload: optimisticMsg,
    });

    enqueuePersist(msgId, {
      id: msgId,
      tripId: selectedTripId,
      message: poll.question,
      messageType: 'poll',
      poll,
    });
  };

  const handleVote = useCallback(
    async (messageId: string, optionId: string) => {
      if (!user || !selectedTripId) return;
      const res = await fetch('/api/chat', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'vote', tripId: selectedTripId, messageId, optionId }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.message) {
          setMessages((prev) => prev.map((m) => (m.id === messageId ? data.message : m)));
          channelRef.current?.send({
            type: 'broadcast',
            event: 'update-message',
            payload: data.message,
          });
        }
      }
    },
    [user, selectedTripId]
  );

  const handleReact = useCallback(
    async (messageId: string, emoji: string) => {
      if (!user || !selectedTripId) return;
      const myName = profile?.full_name || 'You';
      // Optimistic reaction toggle for 0ms lag
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== messageId) return m;
          const reactions = { ...(m.reactions || {}) };
          const list = reactions[emoji] || [];
          const has = list.some((r) => r.user_id === user.id);
          const next = has
            ? list.filter((r) => r.user_id !== user.id)
            : [...list, { user_id: user.id, name: myName }];
          if (next.length === 0) delete reactions[emoji];
          else reactions[emoji] = next;
          return { ...m, reactions };
        })
      );

      const res = await fetch('/api/chat', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'react', tripId: selectedTripId, messageId, emoji }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.message) {
          setMessages((prev) => prev.map((m) => (m.id === messageId ? data.message : m)));
          channelRef.current?.send({
            type: 'broadcast',
            event: 'update-message',
            payload: data.message,
          });
        }
      }
    },
    [user, profile?.full_name, selectedTripId]
  );

  const handleStartEdit = useCallback((msg: StoredChatMessage) => {
    setEditingMsgId(msg.id);
    setEditText(msg.message);
  }, []);

  const handleCancelEdit = useCallback(() => {
    setEditingMsgId(null);
    setEditText('');
  }, []);

  const handleSaveEdit = useCallback(
    async (messageId: string) => {
      if (!editText.trim() || !selectedTripId) return;
      const res = await fetch('/api/chat', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'edit',
          tripId: selectedTripId,
          messageId,
          newText: editText.trim(),
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.message) {
          setMessages((prev) => prev.map((m) => (m.id === messageId ? data.message : m)));
          channelRef.current?.send({
            type: 'broadcast',
            event: 'update-message',
            payload: data.message,
          });
        }
        setEditingMsgId(null);
        setEditText('');
        toast.success('Message updated');
      }
    },
    [editText, selectedTripId]
  );

  if (trips.length === 0) return null;

  const activeEmojiCategory =
    EMOJI_CATEGORIES.find((c) => c.id === emojiTab) || EMOJI_CATEGORIES[0];

  return (
    <Card className="flex flex-col overflow-hidden border-sky-500/30 shadow-sm">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b bg-muted/30 px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
            <MessageCircle className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <CardTitle className="text-base">Trip Group Chat</CardTitle>
              <Badge variant="accent" className="gap-1 text-[10px]">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" /> Live
              </Badge>
            </div>
            <p className="text-[11px] text-muted-foreground">
              {currentTrip ? `${currentTrip.member_count || 1} members · ` : ''}
              Polls, reactions, emojis &amp; read receipts
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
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
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={refreshing}
            onClick={async () => {
              if (!selectedTripId) return;
              setRefreshing(true);
              await loadMessages(selectedTripId, true);
              setRefreshing(false);
              toast.success('Chat synced');
            }}
            title="Refresh messages"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </Button>
        </div>
      </CardHeader>

      <CardContent className="flex flex-col p-0">
        {/* WhatsApp-style Messages Feed */}
        <div
          className={`${
            fullHeight ? 'h-[480px]' : 'h-80'
          } space-y-3 overflow-y-auto bg-[#efeae2]/70 p-4 dark:bg-[#0b141a]`}
        >
          {loadingMsgs ? (
            <div className="space-y-4 py-2">
              <div className="flex items-end gap-2">
                <Skeleton className="h-7 w-7 rounded-full" />
                <Skeleton className="h-12 w-56 rounded-2xl" />
              </div>
              <div className="flex justify-end">
                <Skeleton className="h-12 w-48 rounded-2xl" />
              </div>
              <div className="flex items-end gap-2">
                <Skeleton className="h-7 w-7 rounded-full" />
                <Skeleton className="h-14 w-64 rounded-2xl" />
              </div>
            </div>
          ) : messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <Sparkles className="mb-2 h-7 w-7 text-sky-500/70" />
              <p className="text-sm font-medium text-foreground">No messages yet</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Send a message, start a poll, or tap a quick plan below!
              </p>
            </div>
          ) : (
            messages.map((msg) => (
              <ChatMessageBubble
                key={msg.id}
                msg={msg}
                isMe={msg.user_id === user?.id}
                currentUserId={user?.id}
                otherMemberCount={otherMemberCount}
                isEditing={editingMsgId === msg.id}
                editText={editingMsgId === msg.id ? editText : ''}
                onEditTextChange={setEditText}
                onStartEdit={handleStartEdit}
                onSaveEdit={handleSaveEdit}
                onCancelEdit={handleCancelEdit}
                onVote={handleVote}
                onReact={handleReact}
                onOpenInfo={setInfoMsg}
              />
            ))
          )}
          <div ref={bottomRef} />
        </div>

        {/* Categorized WhatsApp-style Emoji Picker */}
        {emojiOpen && (
          <div className="border-t bg-card p-3 space-y-2">
            <div className="flex items-center justify-between gap-2 border-b pb-2">
              <div className="flex flex-wrap gap-1">
                {EMOJI_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setEmojiTab(cat.id)}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                      emojiTab === cat.id
                        ? 'bg-primary text-primary-foreground'
                        : 'text-muted-foreground hover:bg-muted'
                    }`}
                  >
                    <span>{cat.icon}</span>
                    <span className="hidden sm:inline">{cat.label}</span>
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setEmojiOpen(false)}
                className="rounded-md p-1 text-muted-foreground hover:bg-muted"
                aria-label="Close emoji picker"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="grid max-h-40 grid-cols-8 gap-1 overflow-y-auto sm:grid-cols-10">
              {activeEmojiCategory.emojis.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => setInput((prev) => prev + em)}
                  className="rounded-lg p-1.5 text-xl transition-transform hover:scale-110 hover:bg-muted"
                >
                  {em}
                </button>
              ))}
            </div>
          </div>
        )}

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
          <Button
            type="button"
            size="icon"
            variant={emojiOpen ? 'secondary' : 'ghost'}
            onClick={() => setEmojiOpen((o) => !o)}
            title="Emojis"
          >
            <Smile className="h-5 w-5" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            onClick={() => setPollOpen(true)}
            title="Create Poll"
          >
            <ListChecks className="h-5 w-5" />
          </Button>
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

      {/* Create Poll Dialog */}
      <Dialog open={pollOpen} onOpenChange={setPollOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ListChecks className="h-5 w-5 text-sky-500" /> Create Group Poll
            </DialogTitle>
            <DialogDescription>
              Ask your trip crew to vote on food, timing, or destinations.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreatePoll} className="space-y-4">
            <div className="space-y-1.5">
              <Label>Question</Label>
              <Input
                placeholder="Where should we eat dinner tonight?"
                value={pollQuestion}
                onChange={(e) => setPollQuestion(e.target.value)}
                required
              />
            </div>

            <div className="space-y-2">
              <Label>Options</Label>
              {pollOptions.map((opt, idx) => (
                <div key={idx} className="flex gap-2">
                  <Input
                    placeholder={`Option ${idx + 1}`}
                    value={opt}
                    onChange={(e) =>
                      setPollOptions((prev) =>
                        prev.map((v, i) => (i === idx ? e.target.value : v))
                      )
                    }
                    required={idx < 2}
                  />
                  {pollOptions.length > 2 && (
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      onClick={() =>
                        setPollOptions((prev) => prev.filter((_, i) => i !== idx))
                      }
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              ))}
              {pollOptions.length < 6 && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setPollOptions((prev) => [...prev, ''])}
                >
                  <Plus className="h-3.5 w-3.5" /> Add Option
                </Button>
              )}
            </div>

            <div className="flex items-center justify-between rounded-xl border p-3">
              <div>
                <p className="text-sm font-medium">Allow multiple answers</p>
                <p className="text-xs text-muted-foreground">
                  Off = Single choice · On = Multi-option selection
                </p>
              </div>
              <Switch checked={pollMulti} onCheckedChange={setPollMulti} />
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setPollOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Send Poll</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Message Info Dialog (WhatsApp Read Receipts) */}
      <Dialog open={Boolean(infoMsg)} onOpenChange={(o) => !o && setInfoMsg(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <CheckCheck className="h-5 w-5 text-sky-500" /> Message Info
            </DialogTitle>
            <DialogDescription>
              Sent at {infoMsg ? format(new Date(infoMsg.created_at), 'MMM d, HH:mm') : ''}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Read By ({infoMsg ? infoMsg.read_by.filter((r) => r.user_id !== infoMsg.user_id).length : 0}
              {otherMemberCount > 0 ? ` of ${otherMemberCount}` : ''})
            </p>
            {!infoMsg ||
            infoMsg.read_by.filter((r) => r.user_id !== infoMsg.user_id).length === 0 ? (
              <p className="py-4 text-center text-xs text-muted-foreground">
                Not seen by anyone else yet.
              </p>
            ) : (
              <div className="divide-y rounded-xl border">
                {infoMsg.read_by
                  .filter((r) => r.user_id !== infoMsg.user_id)
                  .map((r) => (
                    <div
                      key={r.user_id}
                      className="flex items-center justify-between px-3 py-2.5 text-xs"
                    >
                      <span className="font-medium">{r.name}</span>
                      <span className="text-muted-foreground">
                        {format(new Date(r.seen_at), 'MMM d, HH:mm')}
                      </span>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
