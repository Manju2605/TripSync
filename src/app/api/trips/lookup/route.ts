import { NextResponse } from 'next/server';
import { createClient, createAdminClient } from '@/lib/supabase/server';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get('code')?.trim().toUpperCase();

  if (!code) {
    return NextResponse.json({ error: 'Trip code is required.' }, { status: 400 });
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }

    const admin = createAdminClient();
    const { data: trip, error } = await admin
      .from('trips')
      .select(
        `
        id, name, description, starting_location, destination,
        start_date, end_date, cover_image_url, visibility,
        join_code, require_approval, created_by,
        owner:profiles!trips_created_by_fkey(id, full_name, avatar_url),
        trip_members(id, user_id, role, status, profile:profiles(id, full_name, avatar_url))
      `
      )
      .eq('join_code', code)
      .single();

    if (error || !trip) {
      return NextResponse.json({ error: 'No trip found with that code.' }, { status: 404 });
    }

    return NextResponse.json({ trip });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to look up trip.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { tripId } = (await request.json()) as { tripId?: string };
    if (!tripId) {
      return NextResponse.json({ error: 'tripId is required.' }, { status: 400 });
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }

    const admin = createAdminClient();
    const { data: trip, error: tripErr } = await admin
      .from('trips')
      .select('id, name, require_approval, created_by')
      .eq('id', tripId)
      .single();

    if (tripErr || !trip) {
      return NextResponse.json({ error: 'Trip not found.' }, { status: 404 });
    }

    const { data: existing } = await admin
      .from('trip_members')
      .select('id, status')
      .eq('trip_id', tripId)
      .eq('user_id', user.id)
      .maybeSingle();

    if (existing) {
      if (existing.status === 'active') {
        return NextResponse.json({ status: 'active', message: 'You are already a member.' });
      }
      if (existing.status === 'pending') {
        return NextResponse.json({ status: 'pending', message: 'Your request is pending approval.' });
      }
    }

    const nextStatus = trip.require_approval ? 'pending' : 'active';
    const { error: insertErr } = await admin.from('trip_members').upsert(
      {
        trip_id: tripId,
        user_id: user.id,
        role: 'member',
        status: nextStatus,
      },
      { onConflict: 'trip_id,user_id' }
    );

    if (insertErr) {
      return NextResponse.json({ error: insertErr.message }, { status: 500 });
    }

    // Notify trip owner
    const { data: profile } = await admin
      .from('profiles')
      .select('full_name')
      .eq('id', user.id)
      .single();

    await admin.from('notifications').insert({
      user_id: trip.created_by,
      trip_id: tripId,
      type: 'trip_join',
      title: trip.require_approval ? 'New Join Request' : 'New Trip Member',
      message: `${profile?.full_name || 'A traveler'} ${
        trip.require_approval ? 'requested to join' : 'joined'
      } ${trip.name}.`,
      link: `/trips/${tripId}`,
    });

    return NextResponse.json({
      status: nextStatus,
      message: trip.require_approval
        ? 'Join request sent to the trip owner for approval.'
        : 'Successfully joined the trip!',
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to join trip.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
