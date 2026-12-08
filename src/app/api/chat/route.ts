import { NextResponse } from 'next/server';
import { createClient, createAdminClient } from '@/lib/supabase/server';

export interface ReadReceipt {
  user_id: string;
  name: string;
  seen_at: string;
}

export interface PollOption {
  id: string;
  text: string;
  votes: string[]; // array of user_ids
}

export interface PollData {
  question: string;
  allowMultiple: boolean;
  options: PollOption[];
}

export interface MessageReaction {
  user_id: string;
  name: string;
}

export interface StoredChatMessage {
  id: string;
  trip_id: string;
  user_id: string;
  sender_name: string;
  sender_avatar: string | null;
  message: string;
  message_type: 'text' | 'plan' | 'location' | 'poll';
  poll?: PollData;
  reactions?: Record<string, MessageReaction[]>;
  edited_at?: string;
  read_by: ReadReceipt[];
  created_at: string;
}

// Per-trip promise queue to serialize read-modify-write storage updates
const tripWriteLocks = new Map<string, Promise<void>>();

async function withTripLock<T>(tripId: string, fn: () => Promise<T>): Promise<T> {
  const previous = tripWriteLocks.get(tripId) || Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  tripWriteLocks.set(tripId, previous.then(() => current));
  await previous;
  try {
    return await fn();
  } finally {
    release();
    if (tripWriteLocks.get(tripId) === current) {
      tripWriteLocks.delete(tripId);
    }
  }
}

async function verifyMember(tripId: string, userId: string) {
  const admin = createAdminClient();
  const { data } = await admin
    .from('trip_members')
    .select('id')
    .eq('trip_id', tripId)
    .eq('user_id', userId)
    .eq('status', 'active')
    .maybeSingle();
  return Boolean(data);
}

async function readStorageChat(tripId: string): Promise<StoredChatMessage[]> {
  const admin = createAdminClient();
  const { data, error } = await admin.storage
    .from('travel-vault')
    .download(`_chat/${tripId}.json`);
  if (error || !data) return [];
  try {
    const text = await data.text();
    const parsed = JSON.parse(text);
    return Array.isArray(parsed)
      ? parsed.map((m) => ({ ...m, read_by: Array.isArray(m.read_by) ? m.read_by : [] }))
      : [];
  } catch {
    return [];
  }
}

async function writeStorageChat(tripId: string, messages: StoredChatMessage[]) {
  const admin = createAdminClient();
  const trimmed = messages.slice(-200);
  const blob = new Blob([JSON.stringify(trimmed)], { type: 'application/json' });
  await admin.storage.from('travel-vault').upload(`_chat/${tripId}.json`, blob, {
    upsert: true,
    contentType: 'application/json',
  });
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const tripId = searchParams.get('tripId');
  if (!tripId) {
    return NextResponse.json({ error: 'tripId is required' }, { status: 400 });
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const isMember = await verifyMember(tripId, user.id);
    if (!isMember) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const messages = await readStorageChat(tripId);
    return NextResponse.json(
      { messages },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to load chat';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      id?: string;
      tripId?: string;
      message?: string;
      messageType?: 'text' | 'plan' | 'location' | 'poll';
      poll?: PollData;
    };

    const tripId = body.tripId;
    const text = body.message?.trim() || (body.poll ? body.poll.question : '');
    if (!tripId || !text) {
      return NextResponse.json({ error: 'tripId and message are required' }, { status: 400 });
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const isMember = await verifyMember(tripId, user.id);
    if (!isMember) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const admin = createAdminClient();
    const { data: profile } = await admin
      .from('profiles')
      .select('full_name, avatar_url')
      .eq('id', user.id)
      .single();

    const newMsg: StoredChatMessage = {
      id: body.id || crypto.randomUUID(),
      trip_id: tripId,
      user_id: user.id,
      sender_name: profile?.full_name || 'Member',
      sender_avatar: profile?.avatar_url || null,
      message: text,
      message_type: body.messageType || 'text',
      poll: body.poll,
      reactions: {},
      read_by: [],
      created_at: new Date().toISOString(),
    };

    await withTripLock(tripId, async () => {
      const existing = await readStorageChat(tripId);
      if (!existing.some((m) => m.id === newMsg.id)) {
        await writeStorageChat(tripId, [...existing, newMsg]);
      }
    });

    return NextResponse.json({ message: newMsg });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to send message';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const body = (await request.json()) as {
      action: 'edit' | 'vote' | 'mark-seen' | 'react';
      tripId?: string;
      messageId?: string;
      newText?: string;
      optionId?: string;
      emoji?: string;
    };

    const { action, tripId } = body;
    if (!tripId || !action) {
      return NextResponse.json({ error: 'tripId and action are required' }, { status: 400 });
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const isMember = await verifyMember(tripId, user.id);
    if (!isMember) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const admin = createAdminClient();
    const { data: profile } = await admin
      .from('profiles')
      .select('full_name')
      .eq('id', user.id)
      .single();

    const result = await withTripLock(tripId, async () => {
      const messages = await readStorageChat(tripId);
      let updatedMessage: StoredChatMessage | null = null;
      let changed = false;

      if (action === 'edit') {
        const trimmed = body.newText?.trim();
        if (!body.messageId || !trimmed) {
          return { error: 'messageId and newText required', status: 400 as const };
        }
        for (const m of messages) {
          if (m.id === body.messageId && m.user_id === user.id) {
            m.message = trimmed;
            m.edited_at = new Date().toISOString();
            updatedMessage = m;
            changed = true;
            break;
          }
        }
      } else if (action === 'vote') {
        if (!body.messageId || !body.optionId) {
          return { error: 'messageId and optionId required', status: 400 as const };
        }
        for (const m of messages) {
          if (m.id === body.messageId && m.poll) {
            const allowMulti = m.poll.allowMultiple;
            m.poll.options = m.poll.options.map((opt) => {
              const hasVoted = opt.votes.includes(user.id);
              if (opt.id === body.optionId) {
                return {
                  ...opt,
                  votes: hasVoted
                    ? opt.votes.filter((id) => id !== user.id)
                    : [...opt.votes, user.id],
                };
              }
              return allowMulti
                ? opt
                : { ...opt, votes: opt.votes.filter((id) => id !== user.id) };
            });
            updatedMessage = m;
            changed = true;
            break;
          }
        }
      } else if (action === 'react') {
        if (!body.messageId || !body.emoji) {
          return { error: 'messageId and emoji required', status: 400 as const };
        }
        const reactorName = profile?.full_name || 'Member';
        for (const m of messages) {
          if (m.id === body.messageId) {
            const reactions = { ...(m.reactions || {}) };
            const current = reactions[body.emoji] || [];
            const exists = current.some((r) => r.user_id === user.id);
            const nextList = exists
              ? current.filter((r) => r.user_id !== user.id)
              : [...current, { user_id: user.id, name: reactorName }];
            if (nextList.length === 0) {
              delete reactions[body.emoji];
            } else {
              reactions[body.emoji] = nextList;
            }
            m.reactions = reactions;
            updatedMessage = m;
            changed = true;
            break;
          }
        }
      } else if (action === 'mark-seen') {
        const now = new Date().toISOString();
        const readerName = profile?.full_name || 'Member';
        for (const m of messages) {
          if (
            m.user_id !== user.id &&
            !m.read_by.some((r) => r.user_id === user.id)
          ) {
            m.read_by.push({ user_id: user.id, name: readerName, seen_at: now });
            changed = true;
          }
        }
      }

      if (changed) {
        await writeStorageChat(tripId, messages);
      }

      return {
        message: updatedMessage,
        messages: action === 'mark-seen' ? messages : undefined,
      };
    });

    if ('error' in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json(result);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to update chat';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
