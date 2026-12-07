import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { loadSyncyUserContext } from '@/lib/syncy/context';
import { generateSyncyResponse } from '@/lib/syncy/ai-provider';
import { syncyChatRequestSchema } from '@/lib/syncy/validation';

const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 20;
const rateBuckets = new Map<string, number[]>();

function isRateLimited(userId: string): boolean {
  const now = Date.now();
  const recent = (rateBuckets.get(userId) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (recent.length >= RATE_MAX_REQUESTS) {
    rateBuckets.set(userId, recent);
    return true;
  }
  recent.push(now);
  rateBuckets.set(userId, recent);
  return false;
}

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }

    if (isRateLimited(user.id)) {
      return NextResponse.json(
        { error: 'Too many requests to Syncy. Please wait a moment and try again.' },
        { status: 429 }
      );
    }

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
    }

    const parsed = syncyChatRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message || 'Invalid message payload.';
      return NextResponse.json({ error: firstIssue }, { status: 400 });
    }

    const ctx = await loadSyncyUserContext(supabase, user.id, user.email);
    const result = await generateSyncyResponse({
      message: parsed.data.message,
      history: parsed.data.history,
      currentRoute: parsed.data.currentRoute,
      ctx,
      supabase,
    });

    return NextResponse.json(result);
  } catch {
    return NextResponse.json(
      { error: 'Syncy encountered an unexpected error. Please try again.' },
      { status: 500 }
    );
  }
}
