import type { SupabaseClient } from '@supabase/supabase-js';
import { EXPENSE_CATEGORIES } from '@/constants';
import { calculateEqualSplits, computeTripBalancesAndSettlements } from '@/lib/settlement';
import type { SyncyTripSummary, SyncyUserContext } from '@/lib/syncy/context';
import type { SyncyActionProposal, WhatIfScenario } from '@/lib/syncy/types';
import type {
  Expense,
  ExpenseCategory,
  ItineraryItem,
  SettlementPayment,
  TripMember,
} from '@/types/database';

export interface SyncyToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface SyncyToolExecutionResult {
  output: unknown;
  proposal?: SyncyActionProposal;
  simulation?: WhatIfScenario;
}

export const SYNCY_TOOL_DEFINITIONS: SyncyToolDefinition[] = [
  {
    name: 'getUpcomingTrips',
    description: 'Returns the authenticated user upcoming and ongoing trips with dates, budgets, spending, and members.',
    parameters: { type: 'object', properties: {}, required: [] },
  },
  {
    name: 'getTripDetails',
    description: 'Get full details for a specific trip belonging to the authenticated user by tripId or tripName.',
    parameters: {
      type: 'object',
      properties: {
        tripId: { type: 'string', description: 'UUID of the trip' },
        tripName: { type: 'string', description: 'Partial or exact trip name or destination' },
      },
    },
  },
  {
    name: 'getTripMembers',
    description: 'List active members and roles for one of the user trips.',
    parameters: {
      type: 'object',
      properties: {
        tripId: { type: 'string' },
        tripName: { type: 'string' },
      },
    },
  },
  {
    name: 'getTripExpenses',
    description: 'List recorded expenses and category breakdown for a trip.',
    parameters: {
      type: 'object',
      properties: {
        tripId: { type: 'string' },
        tripName: { type: 'string' },
      },
    },
  },
  {
    name: 'getExpenseSummary',
    description: 'Returns overall spending summary across all trips or a specific trip, including budget utilization and per-category breakdown.',
    parameters: {
      type: 'object',
      properties: {
        tripId: { type: 'string' },
        tripName: { type: 'string' },
      },
    },
  },
  {
    name: 'getPendingSettlements',
    description: 'Returns optimized pending settlements (who owes whom) for a trip or across all trips.',
    parameters: {
      type: 'object',
      properties: {
        tripId: { type: 'string' },
        tripName: { type: 'string' },
      },
    },
  },
  {
    name: 'getTripItinerary',
    description: 'Returns day-by-day planned itinerary activities for a trip.',
    parameters: {
      type: 'object',
      properties: {
        tripId: { type: 'string' },
        tripName: { type: 'string' },
      },
    },
  },
  {
    name: 'getUserProfile',
    description: 'Returns the authenticated user profile and travel reminders.',
    parameters: { type: 'object', properties: {}, required: [] },
  },
  {
    name: 'getTravelReminders',
    description: 'Returns upcoming departures, budget warnings, and empty itinerary reminders.',
    parameters: { type: 'object', properties: {}, required: [] },
  },
  {
    name: 'searchNearbyPlaces',
    description: 'Search attractions, restaurants, hotels, or temples near a destination using Google Places API.',
    parameters: {
      type: 'object',
      properties: {
        destination: { type: 'string', description: 'City or place name, e.g. Tirupati or Goa' },
        query: { type: 'string', description: 'Optional specific place type or search phrase' },
        category: {
          type: 'string',
          enum: ['tourist_attraction', 'restaurant', 'lodging', 'park', 'museum'],
        },
      },
      required: ['destination'],
    },
  },
  {
    name: 'calculateExpenseSplit',
    description: 'Calculate an equal split for an amount among N people or trip members without modifying the database.',
    parameters: {
      type: 'object',
      properties: {
        amount: { type: 'number' },
        participantCount: { type: 'number' },
        tripName: { type: 'string' },
      },
      required: ['amount'],
    },
  },
  {
    name: 'prepareTripCreation',
    description: 'Prepare a confirmation card to create a new TripSync trip. Never creates directly until user confirms.',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        starting_location: { type: 'string' },
        destination: { type: 'string' },
        start_date: { type: 'string', description: 'YYYY-MM-DD' },
        end_date: { type: 'string', description: 'YYYY-MM-DD' },
        estimated_budget: { type: 'number' },
        description: { type: 'string' },
      },
      required: ['name', 'destination', 'start_date', 'end_date', 'estimated_budget'],
    },
  },
  {
    name: 'prepareExpenseEntry',
    description: 'Prepare an interactive confirmation card to add a new trip expense and split it among participants.',
    parameters: {
      type: 'object',
      properties: {
        tripId: { type: 'string' },
        tripName: { type: 'string' },
        title: { type: 'string' },
        amount: { type: 'number' },
        category: { type: 'string', enum: [...EXPENSE_CATEGORIES] },
        participantCount: { type: 'number', description: 'Optional number of members to split between' },
        expense_date: { type: 'string', description: 'YYYY-MM-DD' },
        description: { type: 'string' },
      },
      required: ['title', 'amount'],
    },
  },
  {
    name: 'prepareItineraryItem',
    description: 'Prepare an interactive confirmation card to add an activity to a trip itinerary.',
    parameters: {
      type: 'object',
      properties: {
        tripId: { type: 'string' },
        tripName: { type: 'string' },
        day_number: { type: 'number' },
        activity: { type: 'string' },
        location_name: { type: 'string' },
        start_time: { type: 'string', description: 'HH:MM 24h format' },
        estimated_cost: { type: 'number' },
        notes: { type: 'string' },
      },
      required: ['activity', 'location_name'],
    },
  },
  {
    name: 'prepareSettlement',
    description: 'Prepare an interactive confirmation card to record a settlement payment between trip members.',
    parameters: {
      type: 'object',
      properties: {
        tripId: { type: 'string' },
        tripName: { type: 'string' },
        toMemberName: { type: 'string' },
        amount: { type: 'number' },
        payment_method: { type: 'string' },
      },
      required: ['amount'],
    },
  },
  {
    name: 'prepareTripInvitation',
    description: 'Prepare a confirmation card to invite a friend by email to a trip (trip owner/admin only).',
    parameters: {
      type: 'object',
      properties: {
        tripId: { type: 'string' },
        tripName: { type: 'string' },
        invited_email: { type: 'string' },
      },
      required: ['invited_email'],
    },
  },
  {
    name: 'simulateWhatIf',
    description: 'Create an interactive What-If cost simulation card (travelers, duration, hotel/night, transport, food) without affecting actual expenses.',
    parameters: {
      type: 'object',
      properties: {
        destination: { type: 'string' },
        travelers: { type: 'number' },
        days: { type: 'number' },
        hotelPerNight: { type: 'number' },
        transportTotal: { type: 'number' },
        foodPerPersonPerDay: { type: 'number' },
        activitiesTotal: { type: 'number' },
      },
      required: ['destination'],
    },
  },
];

function resolveUserTrip(
  ctx: SyncyUserContext,
  tripId?: unknown,
  tripName?: unknown
): SyncyTripSummary | null {
  if (typeof tripId === 'string' && tripId.trim()) {
    const exact = ctx.trips.find((t) => t.id === tripId.trim());
    return exact ?? null;
  }
  if (typeof tripName === 'string' && tripName.trim()) {
    const q = tripName.trim().toLowerCase();
    const matched = ctx.trips.find(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.destination.toLowerCase().includes(q)
    );
    if (matched) return matched;
  }
  if (ctx.trips.length === 0) return null;
  // Prefer upcoming/ongoing trip, otherwise latest trip
  return (
    ctx.trips.find((t) => t.status === 'ongoing') ||
    ctx.trips.find((t) => t.status === 'upcoming') ||
    ctx.trips[ctx.trips.length - 1]
  );
}

function normalizeCategory(raw: unknown): ExpenseCategory {
  if (typeof raw === 'string') {
    const found = EXPENSE_CATEGORIES.find((c) => c.toLowerCase() === raw.trim().toLowerCase());
    if (found) return found;
    const lower = raw.toLowerCase();
    if (lower.includes('hotel') || lower.includes('stay') || lower.includes('room')) {
      return 'Accommodation';
    }
    if (lower.includes('dinner') || lower.includes('lunch') || lower.includes('meal') || lower.includes('cafe')) {
      return 'Food';
    }
    if (lower.includes('cab') || lower.includes('flight') || lower.includes('train') || lower.includes('bus') || lower.includes('taxi')) {
      return 'Transportation';
    }
  }
  return 'Other';
}

/**
 * Executes a validated Syncy read or prepare tool scoped strictly to the authenticated user.
 */
export async function executeSyncyTool(
  name: string,
  rawArgs: Record<string, unknown>,
  ctx: SyncyUserContext,
  supabase: SupabaseClient
): Promise<SyncyToolExecutionResult> {
  const args = rawArgs && typeof rawArgs === 'object' ? rawArgs : {};

  switch (name) {
    case 'getUpcomingTrips': {
      const upcoming = ctx.trips.filter((t) => t.status !== 'completed');
      return {
        output: {
          count: upcoming.length,
          trips: upcoming,
        },
      };
    }

    case 'getTripDetails': {
      const trip = resolveUserTrip(ctx, args.tripId, args.tripName);
      if (!trip) {
        return {
          output: {
            found: false,
            error:
              typeof args.tripId === 'string'
                ? 'Trip not found or you are not an active member.'
                : 'You do not have any matching trips yet.',
          },
        };
      }
      return { output: { found: true, trip } };
    }

    case 'getTripMembers': {
      const trip = resolveUserTrip(ctx, args.tripId, args.tripName);
      if (!trip) return { output: { found: false, error: 'No accessible matching trip found.' } };
      return {
        output: {
          trip_id: trip.id,
          trip_name: trip.name,
          member_count: trip.member_count,
          members: trip.members,
        },
      };
    }

    case 'getTripExpenses': {
      const trip = resolveUserTrip(ctx, args.tripId, args.tripName);
      if (!trip) return { output: { found: false, error: 'No accessible matching trip found.' } };
      const { data, error } = await supabase
        .from('expenses')
        .select('id, title, amount, category, expense_date, paid_by, split_type')
        .eq('trip_id', trip.id)
        .order('expense_date', { ascending: false })
        .limit(30);
      if (error) return { output: { error: error.message } };
      const list = (data || []) as Array<Pick<Expense, 'id' | 'title' | 'amount' | 'category' | 'expense_date' | 'paid_by' | 'split_type'>>;
      const memberName = new Map(trip.members.map((m) => [m.user_id, m.full_name]));
      return {
        output: {
          trip_id: trip.id,
          trip_name: trip.name,
          total_spent: trip.total_spent,
          estimated_budget: trip.estimated_budget,
          expenses: list.map((e) => ({
            ...e,
            paid_by_name: memberName.get(e.paid_by) || 'Member',
          })),
        },
      };
    }

    case 'getExpenseSummary': {
      const targetTrips =
        args.tripId || args.tripName
          ? [resolveUserTrip(ctx, args.tripId, args.tripName)].filter(Boolean) as SyncyTripSummary[]
          : ctx.trips;
      if (targetTrips.length === 0) {
        return { output: { total_spent: 0, trips: [], category_breakdown: [] } };
      }
      const ids = targetTrips.map((t) => t.id);
      const { data } = await supabase
        .from('expenses')
        .select('category, amount')
        .in('trip_id', ids);
      const catTotals = new Map<string, number>();
      let sum = 0;
      for (const row of data || []) {
        const amt = Number(row.amount) || 0;
        sum += amt;
        catTotals.set(row.category, (catTotals.get(row.category) || 0) + amt);
      }
      return {
        output: {
          total_spent: Math.round(sum * 100) / 100,
          you_owe: ctx.totals.you_owe,
          owed_to_you: ctx.totals.owed_to_you,
          category_breakdown: Array.from(catTotals.entries()).map(([category, amount]) => ({
            category,
            amount: Math.round(amount * 100) / 100,
          })),
          trips: targetTrips.map((t) => ({
            name: t.name,
            budget: t.estimated_budget,
            spent: t.total_spent,
            remaining: Math.round((t.estimated_budget - t.total_spent) * 100) / 100,
          })),
        },
      };
    }

    case 'getPendingSettlements': {
      const targetTrips =
        args.tripId || args.tripName
          ? [resolveUserTrip(ctx, args.tripId, args.tripName)].filter(Boolean) as SyncyTripSummary[]
          : ctx.trips;
      const results = [];
      for (const trip of targetTrips) {
        const [{ data: memData }, { data: expData }, { data: payData }] = await Promise.all([
          supabase
            .from('trip_members')
            .select('user_id, role, status, profile:profiles(id, full_name, email)')
            .eq('trip_id', trip.id)
            .eq('status', 'active'),
          supabase.from('expenses').select('*, splits:expense_splits(*)').eq('trip_id', trip.id),
          supabase.from('settlement_payments').select('*').eq('trip_id', trip.id),
        ]);
        const members = (memData || []) as unknown as TripMember[];
        const { transfers } = computeTripBalancesAndSettlements(
          members,
          (expData || []) as Expense[],
          (payData || []) as SettlementPayment[]
        );
        results.push({
          trip_id: trip.id,
          trip_name: trip.name,
          transfers: transfers.map((t) => ({
            from_user_id: t.fromUserId,
            from_name: t.fromProfile?.full_name || 'Member',
            to_user_id: t.toUserId,
            to_name: t.toProfile?.full_name || 'Member',
            amount: t.amount,
          })),
        });
      }
      return { output: { settlements: results } };
    }

    case 'getTripItinerary': {
      const trip = resolveUserTrip(ctx, args.tripId, args.tripName);
      if (!trip) return { output: { found: false, error: 'No accessible matching trip found.' } };
      const { data, error } = await supabase
        .from('itinerary_items')
        .select('id, day_number, start_time, activity, location_name, estimated_cost, notes')
        .eq('trip_id', trip.id)
        .order('day_number', { ascending: true })
        .order('sort_order', { ascending: true });
      if (error) return { output: { error: error.message } };
      return {
        output: {
          trip_id: trip.id,
          trip_name: trip.name,
          items: (data || []) as Partial<ItineraryItem>[],
        },
      };
    }

    case 'getUserProfile': {
      return {
        output: {
          profile: ctx.profile,
          totals: ctx.totals,
          reminders: ctx.reminders,
        },
      };
    }

    case 'getTravelReminders': {
      return { output: { reminders: ctx.reminders } };
    }

    case 'searchNearbyPlaces': {
      const destination =
        typeof args.destination === 'string' && args.destination.trim()
          ? args.destination.trim()
          : ctx.trips[0]?.destination || '';
      if (!destination) {
        return { output: { error: 'Please specify a destination to explore.' } };
      }
      const apiKey =
        process.env.GOOGLE_PLACES_API_KEY || process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
      if (!apiKey || apiKey.includes('your-google')) {
        return {
          output: {
            configured: false,
            destination,
            message:
              'Google Places API key is not configured on the server (GOOGLE_PLACES_API_KEY). I cannot fetch live Google Places ratings right now.',
          },
        };
      }
      const category = typeof args.category === 'string' ? args.category.replace(/_/g, ' ') : 'attractions';
      const q = typeof args.query === 'string' && args.query.trim() ? args.query.trim() : category;
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': apiKey,
            'X-Goog-FieldMask':
              'places.displayName,places.formattedAddress,places.rating,places.regularOpeningHours',
          },
          body: JSON.stringify({
            textQuery: `${q} in ${destination}`,
            maxResultCount: 6,
          }),
          signal: controller.signal,
        });
        clearTimeout(timer);
        if (!res.ok) {
          return { output: { configured: true, error: `Places API returned ${res.status}` } };
        }
        const json = await res.json();
        const places = ((json.places || []) as Array<{
          displayName?: { text: string };
          formattedAddress?: string;
          rating?: number;
          regularOpeningHours?: { openNow?: boolean };
        }>).map((p) => ({
          name: p.displayName?.text || 'Place',
          address: p.formattedAddress || '',
          rating: p.rating ?? null,
          open_now: p.regularOpeningHours?.openNow ?? null,
        }));
        return { output: { configured: true, destination, places } };
      } catch {
        return { output: { configured: true, error: 'Timed out querying Google Places.' } };
      }
    }

    case 'calculateExpenseSplit': {
      const amount = Number(args.amount);
      if (!Number.isFinite(amount) || amount <= 0) {
        return { output: { error: 'Amount must be greater than 0.' } };
      }
      const trip = args.tripName ? resolveUserTrip(ctx, undefined, args.tripName) : null;
      const count = Math.max(
        1,
        Math.min(
          50,
          Math.round(Number(args.participantCount) || trip?.member_count || 2)
        )
      );
      const fakeIds = Array.from({ length: count }, (_, i) => `member_${i + 1}`);
      const splitMap = calculateEqualSplits(amount, fakeIds);
      const shares = Object.values(splitMap);
      return {
        output: {
          amount,
          participants: count,
          individual_share: shares[0],
          shares,
        },
      };
    }

    case 'prepareTripCreation': {
      const nameVal = String(args.name || '').trim();
      const destination = String(args.destination || '').trim();
      const startingLocation = String(args.starting_location || 'Home').trim();
      const startDate = String(args.start_date || ctx.today).slice(0, 10);
      const endDate = String(args.end_date || startDate).slice(0, 10);
      const budget = Math.max(0, Number(args.estimated_budget) || 0);
      if (!nameVal || !destination) {
        return { output: { error: 'Trip name and destination are required.' } };
      }
      const proposal: SyncyActionProposal = {
        id: `prop-${Date.now()}`,
        type: 'create_trip',
        title: `Create Trip: ${nameVal}`,
        summary: `${startingLocation} → ${destination} (${startDate} to ${endDate})`,
        data: {
          name: nameVal,
          starting_location: startingLocation,
          destination,
          start_date: startDate,
          end_date: endDate < startDate ? startDate : endDate,
          estimated_budget: budget,
          description: typeof args.description === 'string' ? args.description : undefined,
        },
      };
      return { output: { prepared: true, proposal }, proposal };
    }

    case 'prepareExpenseEntry': {
      const trip = resolveUserTrip(ctx, args.tripId, args.tripName);
      if (!trip) {
        return { output: { error: 'You need at least one active trip before adding an expense.' } };
      }
      const amount = Number(args.amount);
      if (!Number.isFinite(amount) || amount <= 0) {
        return { output: { error: 'Expense amount must be greater than 0.' } };
      }
      const title = String(args.title || '').trim() || 'Trip Expense';
      const category = normalizeCategory(args.category || title);
      const requestedCount = Number(args.participantCount);
      const selectedMembers =
        Number.isFinite(requestedCount) && requestedCount > 0 && requestedCount < trip.members.length
          ? trip.members.slice(0, Math.round(requestedCount))
          : trip.members;
      const participantIds = selectedMembers.map((m) => m.user_id);
      const participantNames = selectedMembers.map((m) => m.full_name);
      const perPerson =
        participantIds.length > 0
          ? Math.round((amount / participantIds.length) * 100) / 100
          : amount;

      const proposal: SyncyActionProposal = {
        id: `prop-${Date.now()}`,
        type: 'add_expense',
        title: `Add Expense: ${title}`,
        summary: `${category} · ${amount} split between ${participantIds.length} member(s)`,
        data: {
          trip_id: trip.id,
          trip_name: trip.name,
          title,
          amount,
          category,
          paid_by: ctx.userId,
          paid_by_name: ctx.profile.full_name,
          expense_date:
            typeof args.expense_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.expense_date)
              ? args.expense_date
              : ctx.today,
          split_type: participantIds.length === trip.members.length ? 'equal' : 'selected',
          participant_ids: participantIds,
          participant_names: participantNames,
          per_person_share: perPerson,
          description: typeof args.description === 'string' ? args.description : undefined,
        },
      };
      return { output: { prepared: true, proposal }, proposal };
    }

    case 'prepareItineraryItem': {
      const trip = resolveUserTrip(ctx, args.tripId, args.tripName);
      if (!trip) {
        return { output: { error: 'You need an active trip before adding an itinerary item.' } };
      }
      const activity = String(args.activity || '').trim();
      const locationName = String(args.location_name || '').trim();
      if (!activity || !locationName) {
        return { output: { error: 'Activity and location name are required.' } };
      }
      const dayNumber = Math.max(1, Math.round(Number(args.day_number) || 1));
      const proposal: SyncyActionProposal = {
        id: `prop-${Date.now()}`,
        type: 'add_itinerary_item',
        title: `Add to Day ${dayNumber}: ${activity}`,
        summary: `${locationName} (${trip.name})`,
        data: {
          trip_id: trip.id,
          trip_name: trip.name,
          day_number: dayNumber,
          activity,
          location_name: locationName,
          start_time:
            typeof args.start_time === 'string' && /^\d{2}:\d{2}$/.test(args.start_time)
              ? args.start_time
              : '10:00',
          estimated_cost: Math.max(0, Number(args.estimated_cost) || 0),
          notes: typeof args.notes === 'string' ? args.notes : undefined,
        },
      };
      return { output: { prepared: true, proposal }, proposal };
    }

    case 'prepareSettlement': {
      const trip = resolveUserTrip(ctx, args.tripId, args.tripName);
      if (!trip) {
        return { output: { error: 'No accessible matching trip found.' } };
      }
      const amount = Number(args.amount);
      if (!Number.isFinite(amount) || amount <= 0) {
        return { output: { error: 'Settlement amount must be greater than 0.' } };
      }
      const toQuery = String(args.toMemberName || '').trim().toLowerCase();
      const recipient =
        trip.members.find(
          (m) => m.user_id !== ctx.userId && m.full_name.toLowerCase().includes(toQuery)
        ) || trip.members.find((m) => m.user_id !== ctx.userId);
      if (!recipient) {
        return { output: { error: 'This trip needs another active member to settle with.' } };
      }
      const proposal: SyncyActionProposal = {
        id: `prop-${Date.now()}`,
        type: 'record_settlement',
        title: `Record Settlement to ${recipient.full_name}`,
        summary: `${amount} via ${String(args.payment_method || 'UPI')}`,
        data: {
          trip_id: trip.id,
          trip_name: trip.name,
          from_user_id: ctx.userId,
          from_name: ctx.profile.full_name,
          to_user_id: recipient.user_id,
          to_name: recipient.full_name,
          amount,
          payment_method: String(args.payment_method || 'UPI'),
        },
      };
      return { output: { prepared: true, proposal }, proposal };
    }

    case 'prepareTripInvitation': {
      const trip = resolveUserTrip(ctx, args.tripId, args.tripName);
      if (!trip) {
        return { output: { error: 'No accessible matching trip found.' } };
      }
      if (trip.my_role !== 'owner' && trip.my_role !== 'admin') {
        return {
          output: {
            error: `Only trip owners or admins can send invitations for "${trip.name}". You can still share its join code: ${trip.join_code}.`,
          },
        };
      }
      const email = String(args.invited_email || '').trim().toLowerCase();
      if (!email.includes('@')) {
        return { output: { error: 'Please provide a valid email address.' } };
      }
      const proposal: SyncyActionProposal = {
        id: `prop-${Date.now()}`,
        type: 'invite_member',
        title: `Invite Friend to ${trip.name}`,
        summary: `${email} (Code: ${trip.join_code})`,
        data: {
          trip_id: trip.id,
          trip_name: trip.name,
          invited_email: email,
          join_code: trip.join_code,
        },
      };
      return { output: { prepared: true, proposal }, proposal };
    }

    case 'simulateWhatIf': {
      const destination = String(args.destination || ctx.trips[0]?.destination || 'Your Next Trip').trim();
      const travelers = Math.max(1, Math.min(30, Math.round(Number(args.travelers) || ctx.trips[0]?.member_count || 4)));
      const days = Math.max(1, Math.min(60, Math.round(Number(args.days) || 3)));
      const hotelPerNight = Math.max(0, Number(args.hotelPerNight) || 2500);
      const transportTotal = Math.max(0, Number(args.transportTotal) || 4000);
      const foodPerPersonPerDay = Math.max(0, Number(args.foodPerPersonPerDay) || 800);
      const activitiesTotal = Math.max(0, Number(args.activitiesTotal) || 2000);

      const nights = Math.max(1, days - 1);
      const rooms = Math.max(1, Math.ceil(travelers / 2));
      const totalEstimated =
        Math.round((nights * rooms * hotelPerNight + transportTotal + travelers * days * foodPerPersonPerDay + activitiesTotal) * 100) / 100;
      const perPersonEstimated = Math.round((totalEstimated / travelers) * 100) / 100;

      const simulation: WhatIfScenario = {
        id: `sim-${Date.now()}`,
        label: `${destination} (${travelers}p · ${days}d)`,
        destination,
        travelers,
        days,
        hotelPerNight,
        transportTotal,
        foodPerPersonPerDay,
        activitiesTotal,
        totalEstimated,
        perPersonEstimated,
      };
      return { output: { simulated: true, simulation }, simulation };
    }

    default:
      return { output: { error: `Unknown tool: ${name}` } };
  }
}
