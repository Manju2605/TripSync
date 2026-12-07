import { NextResponse } from 'next/server';
import { createClient, createAdminClient } from '@/lib/supabase/server';

export interface StoredChatMessage {
  id: string;
  trip_id: string;
  user_id: string;
  sender_name: string;
  sender_avatar: string | null;
  message: string;
  message_type: 'text' | 'plan' | 'location';
  created_at: string;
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
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeStorageChat(tripId: string, messages: StoredChatMessage[]) {
  const admin = createAdminClient();
  const trimmed = messages.slice(-150);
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

    const admin = createAdminClient();
    const { data, error } = await admin
      .from('trip_messages')
      .select('*, profile:profiles!trip_messages_user_id_fkey(full_name, avatar_url)')
      .eq('trip_id', tripId)
      .order('created_at', { ascending: true })
      .limit(150);

    if (!error && data) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const messages: StoredChatMessage[] = data.map((row: any) => ({
        id: row.id,
        trip_id: row.trip_id,
        user_id: row.user_id,
        sender_name: row.profile?.full_name || 'Member',
        sender_avatar: row.profile?.avatar_url || null,
        message: row.message,
        message_type: row.message_type || 'text',
        created_at: row.created_at,
      }));
      return NextResponse.json({ messages });
    }

    // Fallback to persistent Supabase Storage JSON if trip_messages table isn't migrated yet
    const messages = await readStorageChat(tripId);
    return NextResponse.json({ messages });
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
      messageType?: 'text' | 'plan' | 'location';
    };

    const tripId = body.tripId;
    const text = body.message?.trim();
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
      created_at: new Date().toISOString(),
    };

    const { error: insertErr } = await admin.from('trip_messages').insert({
      id: newMsg.id,
      trip_id: tripId,
      user_id: user.id,
      message: text,
      message_type: newMsg.message_type,
    });

    if (insertErr) {
      // Fallback to persistent Supabase Storage JSON
      const existing = await readStorageChat(tripId);
      if (!existing.some((m) => m.id === newMsg.id)) {
        await writeStorageChat(tripId, [...existing, newMsg]);
      }
    }

    return NextResponse.json({ message: newMsg });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to send message';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
