import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { calculateEqualSplits } from '@/lib/settlement';
import { syncyActionRequestSchema } from '@/lib/syncy/validation';
import { formatCurrency, generateJoinCode } from '@/lib/utils';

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

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
    }

    const parsed = syncyActionRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message || 'Invalid action payload.';
      return NextResponse.json({ error: firstIssue }, { status: 400 });
    }

    const payload = parsed.data;
    const { data: callerProfile } = await supabase
      .from('profiles')
      .select('full_name')
      .eq('id', user.id)
      .maybeSingle();
    const callerName = callerProfile?.full_name || 'A member';

    if (payload.type === 'create_trip') {
      const joinCode = generateJoinCode();
      const { data: createdTrip, error: tripErr } = await supabase
        .from('trips')
        .insert({
          name: payload.data.name,
          starting_location: payload.data.starting_location,
          destination: payload.data.destination,
          start_date: payload.data.start_date,
          end_date: payload.data.end_date,
          estimated_budget: payload.data.estimated_budget,
          description: payload.data.description || null,
          visibility: 'invite_only',
          require_approval: false,
          join_code: joinCode,
          created_by: user.id,
        })
        .select('id, name, join_code')
        .single();

      if (tripErr || !createdTrip) {
        return NextResponse.json(
          { error: tripErr?.message || 'Could not create trip.' },
          { status: 400 }
        );
      }

      const { error: memberErr } = await supabase.from('trip_members').insert({
        trip_id: createdTrip.id,
        user_id: user.id,
        role: 'owner',
        status: 'active',
      });

      if (memberErr) {
        return NextResponse.json({ error: memberErr.message }, { status: 400 });
      }

      return NextResponse.json({
        ok: true,
        message: `Trip "${createdTrip.name}" created! Invite code: ${createdTrip.join_code}`,
        link: `/trips/${createdTrip.id}`,
      });
    }

    // All remaining actions are scoped to a trip: verify active membership on the server
    const tripId = payload.data.trip_id;
    const { data: activeMembers, error: memErr } = await supabase
      .from('trip_members')
      .select('user_id, role')
      .eq('trip_id', tripId)
      .eq('status', 'active');

    if (memErr || !activeMembers) {
      return NextResponse.json({ error: 'Could not verify trip membership.' }, { status: 403 });
    }

    const callerMember = activeMembers.find((m) => m.user_id === user.id);
    if (!callerMember) {
      return NextResponse.json(
        { error: 'Forbidden: you are not an active member of this trip.' },
        { status: 403 }
      );
    }

    const activeIds = new Set(activeMembers.map((m) => m.user_id as string));

    if (payload.type === 'add_expense') {
      const validParticipants = Array.from(
        new Set(payload.data.participant_ids.filter((id) => activeIds.has(id)))
      );
      if (validParticipants.length === 0) {
        return NextResponse.json(
          { error: 'Participants must be active members of this trip.' },
          { status: 400 }
        );
      }

      const paidBy = activeIds.has(payload.data.paid_by) ? payload.data.paid_by : user.id;
      const { data: insertedExp, error: expErr } = await supabase
        .from('expenses')
        .insert({
          trip_id: tripId,
          title: payload.data.title,
          amount: payload.data.amount,
          category: payload.data.category,
          paid_by: paidBy,
          expense_date: payload.data.expense_date,
          description: payload.data.description || null,
          split_type: validParticipants.length === activeIds.size ? 'equal' : 'selected',
          created_by: user.id,
        })
        .select('id')
        .single();

      if (expErr || !insertedExp) {
        return NextResponse.json(
          { error: expErr?.message || 'Failed to save expense.' },
          { status: 400 }
        );
      }

      const equalSplits = calculateEqualSplits(payload.data.amount, validParticipants);
      const { error: splitErr } = await supabase.from('expense_splits').insert(
        validParticipants.map((uid) => ({
          expense_id: insertedExp.id,
          user_id: uid,
          amount: equalSplits[uid],
          percentage: null,
        }))
      );

      if (splitErr) {
        return NextResponse.json({ error: splitErr.message }, { status: 400 });
      }

      const otherIds = Array.from(activeIds).filter((id) => id !== user.id);
      if (otherIds.length > 0) {
        await supabase.from('notifications').insert(
          otherIds.map((uid) => ({
            user_id: uid,
            trip_id: tripId,
            type: 'expense_added',
            title: 'New Expense Added',
            message: `${callerName} added "${payload.data.title}" (${formatCurrency(
              payload.data.amount
            )}).`,
            link: `/expenses?tripId=${tripId}`,
            is_read: false,
          }))
        );
      }

      return NextResponse.json({
        ok: true,
        message: `Added "${payload.data.title}" (${formatCurrency(payload.data.amount)}) split across ${validParticipants.length} member(s).`,
        link: `/expenses?tripId=${tripId}`,
      });
    }

    if (payload.type === 'add_itinerary_item') {
      const { data: dayRow, error: dayErr } = await supabase
        .from('itineraries')
        .upsert(
          {
            trip_id: tripId,
            day_number: payload.data.day_number,
            title: `Day ${payload.data.day_number}`,
          },
          { onConflict: 'trip_id,day_number' }
        )
        .select('id')
        .single();

      if (dayErr || !dayRow) {
        return NextResponse.json(
          { error: dayErr?.message || 'Failed to prepare itinerary day.' },
          { status: 400 }
        );
      }

      const { count } = await supabase
        .from('itinerary_items')
        .select('id', { count: 'exact', head: true })
        .eq('trip_id', tripId)
        .eq('day_number', payload.data.day_number);

      const { error: itemErr } = await supabase.from('itinerary_items').insert({
        itinerary_id: dayRow.id,
        trip_id: tripId,
        day_number: payload.data.day_number,
        sort_order: count || 0,
        activity: payload.data.activity,
        location_name: payload.data.location_name,
        address: payload.data.address || null,
        start_time: payload.data.start_time || null,
        estimated_cost: payload.data.estimated_cost,
        travel_duration_minutes: payload.data.travel_duration_minutes,
        notes: payload.data.notes || null,
        created_by: user.id,
      });

      if (itemErr) {
        return NextResponse.json({ error: itemErr.message }, { status: 400 });
      }

      const otherIds = Array.from(activeIds).filter((id) => id !== user.id);
      if (otherIds.length > 0) {
        await supabase.from('notifications').insert(
          otherIds.map((uid) => ({
            user_id: uid,
            trip_id: tripId,
            type: 'itinerary_updated',
            title: 'Itinerary Updated',
            message: `${callerName} added "${payload.data.activity}" to Day ${payload.data.day_number}.`,
            link: `/itinerary?tripId=${tripId}`,
            is_read: false,
          }))
        );
      }

      return NextResponse.json({
        ok: true,
        message: `Added "${payload.data.activity}" to Day ${payload.data.day_number}.`,
        link: `/itinerary?tripId=${tripId}`,
      });
    }

    if (payload.type === 'record_settlement') {
      if (
        !activeIds.has(payload.data.from_user_id) ||
        !activeIds.has(payload.data.to_user_id)
      ) {
        return NextResponse.json(
          { error: 'Both settlement participants must be active members of this trip.' },
          { status: 400 }
        );
      }

      const { error: payErr } = await supabase.from('settlement_payments').insert({
        trip_id: tripId,
        from_user_id: payload.data.from_user_id,
        to_user_id: payload.data.to_user_id,
        amount: payload.data.amount,
        payment_method: payload.data.payment_method,
        notes: payload.data.notes || null,
        recorded_by: user.id,
      });

      if (payErr) {
        return NextResponse.json({ error: payErr.message }, { status: 400 });
      }

      const notifyIds = [payload.data.from_user_id, payload.data.to_user_id].filter(
        (id) => id !== user.id
      );
      if (notifyIds.length > 0) {
        await supabase.from('notifications').insert(
          notifyIds.map((uid) => ({
            user_id: uid,
            trip_id: tripId,
            type: 'settlement_completed',
            title: 'Settlement Recorded',
            message: `${callerName} recorded a settlement payment of ${formatCurrency(
              payload.data.amount
            )}.`,
            link: `/expenses?tripId=${tripId}`,
            is_read: false,
          }))
        );
      }

      return NextResponse.json({
        ok: true,
        message: `Recorded settlement payment of ${formatCurrency(payload.data.amount)}.`,
        link: `/expenses?tripId=${tripId}`,
      });
    }

    if (payload.type === 'invite_member') {
      if (callerMember.role !== 'owner' && callerMember.role !== 'admin') {
        return NextResponse.json(
          { error: 'Only trip owners or admins can send invitations.' },
          { status: 403 }
        );
      }

      const email = payload.data.invited_email.toLowerCase();
      const { data: invitee } = await supabase
        .from('profiles')
        .select('id')
        .eq('email', email)
        .maybeSingle();

      const { error: invErr } = await supabase.from('trip_invitations').insert({
        trip_id: tripId,
        invited_by: user.id,
        invited_email: email,
        user_id: invitee?.id || null,
        status: 'pending',
      });

      if (invErr) {
        return NextResponse.json({ error: invErr.message }, { status: 400 });
      }

      if (invitee?.id && invitee.id !== user.id) {
        await supabase.from('notifications').insert({
          user_id: invitee.id,
          trip_id: tripId,
          type: 'invitation',
          title: 'Trip Invitation',
          message: `${callerName} invited you to join a trip on TripSync.`,
          link: `/trips/${tripId}`,
          is_read: false,
        });
      }

      return NextResponse.json({
        ok: true,
        message: `Invitation created for ${email}.`,
        link: `/trips/${tripId}`,
      });
    }

    return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
  } catch {
    return NextResponse.json(
      { error: 'Failed to execute confirmed action.' },
      { status: 500 }
    );
  }
}
