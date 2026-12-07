import type { SupabaseClient } from '@supabase/supabase-js';
import { differenceInCalendarDays, isBefore, parseISO } from 'date-fns';
import { computeTripBalancesAndSettlements } from '@/lib/settlement';
import type {
  Expense,
  ItineraryItem,
  Profile,
  SettlementPayment,
  TripWithMembers,
} from '@/types/database';

export interface SyncyTripSummary {
  id: string;
  name: string;
  starting_location: string;
  destination: string;
  start_date: string;
  end_date: string;
  estimated_budget: number;
  currency: string;
  join_code: string;
  my_role: string;
  status: 'upcoming' | 'ongoing' | 'completed';
  days_until_start: number;
  total_spent: number;
  my_total_paid: number;
  my_total_share: number;
  my_net_balance: number;
  member_count: number;
  members: Array<{ user_id: string; full_name: string; role: string }>;
  itinerary_count: number;
}

export interface SyncyReminder {
  trip_id: string;
  trip_name: string;
  kind: 'upcoming_departure' | 'budget_warning' | 'empty_itinerary';
  message: string;
}

export interface SyncyUserContext {
  userId: string;
  profile: {
    full_name: string;
    first_name: string;
    email: string;
  };
  today: string;
  totals: {
    trip_count: number;
    upcoming_count: number;
    completed_count: number;
    total_expenditure: number;
    you_owe: number;
    owed_to_you: number;
  };
  trips: SyncyTripSummary[];
  reminders: SyncyReminder[];
}

/**
 * Loads the authenticated user's permitted TripSync context using their
 * RLS-enforced Supabase session client.
 */
export async function loadSyncyUserContext(
  supabase: SupabaseClient,
  userId: string,
  fallbackEmail?: string | null
): Promise<SyncyUserContext> {
  const todayDate = new Date();
  const todayIso = todayDate.toISOString().slice(0, 10);

  const [{ data: profileRow }, { data: memberRows }] = await Promise.all([
    supabase.from('profiles').select('id, full_name, email').eq('id', userId).maybeSingle(),
    supabase
      .from('trip_members')
      .select('trip_id, role')
      .eq('user_id', userId)
      .eq('status', 'active'),
  ]);

  const profile = profileRow as Pick<Profile, 'id' | 'full_name' | 'email'> | null;
  const fullName = profile?.full_name?.trim() || 'Traveler';
  const firstName = fullName.split(/\s+/)[0] || 'Traveler';
  const email = profile?.email || fallbackEmail || '';

  const tripIds = (memberRows || []).map((r) => r.trip_id as string);
  const roleByTrip = new Map<string, string>(
    (memberRows || []).map((r) => [r.trip_id as string, String(r.role || 'member')])
  );

  if (tripIds.length === 0) {
    return {
      userId,
      profile: { full_name: fullName, first_name: firstName, email },
      today: todayIso,
      totals: {
        trip_count: 0,
        upcoming_count: 0,
        completed_count: 0,
        total_expenditure: 0,
        you_owe: 0,
        owed_to_you: 0,
      },
      trips: [],
      reminders: [],
    };
  }

  const [
    { data: tripsData },
    { data: expensesData },
    { data: paymentsData },
    { data: itineraryData },
  ] = await Promise.all([
    supabase
      .from('trips')
      .select(
        '*, trip_members(user_id, role, status, profile:profiles(id, full_name, email))'
      )
      .in('id', tripIds)
      .order('start_date', { ascending: true }),
    supabase
      .from('expenses')
      .select('*, splits:expense_splits(*)')
      .in('trip_id', tripIds),
    supabase.from('settlement_payments').select('*').in('trip_id', tripIds),
    supabase.from('itinerary_items').select('id, trip_id').in('trip_id', tripIds),
  ]);

  const allExpenses = (expensesData || []) as Expense[];
  const allPayments = (paymentsData || []) as SettlementPayment[];
  const itineraryRows = (itineraryData || []) as Array<Pick<ItineraryItem, 'id' | 'trip_id'>>;

  let totalExpenditure = 0;
  let youOwe = 0;
  let owedToYou = 0;
  let upcomingCount = 0;
  let completedCount = 0;
  const reminders: SyncyReminder[] = [];

  const trips: SyncyTripSummary[] = ((tripsData || []) as TripWithMembers[]).map((trip) => {
    const activeMembers = (trip.trip_members || []).filter((m) => m.status === 'active');
    const tripExpenses = allExpenses.filter((e) => e.trip_id === trip.id);
    const tripPayments = allPayments.filter((p) => p.trip_id === trip.id);
    const tripItineraryCount = itineraryRows.filter((i) => i.trip_id === trip.id).length;

    const { totalExpenditure: tripSpent, balances } = computeTripBalancesAndSettlements(
      activeMembers,
      tripExpenses,
      tripPayments
    );

    const myBal = balances.find((b) => b.userId === userId);
    totalExpenditure += tripSpent;
    if (myBal) {
      if (myBal.netBalance < -0.01) youOwe += Math.abs(myBal.netBalance);
      if (myBal.netBalance > 0.01) owedToYou += myBal.netBalance;
    }

    const start = parseISO(trip.start_date);
    const end = parseISO(trip.end_date);
    const daysUntilStart = differenceInCalendarDays(start, todayDate);
    const completed = isBefore(end, todayDate);
    const status: SyncyTripSummary['status'] = completed
      ? 'completed'
      : daysUntilStart <= 0
        ? 'ongoing'
        : 'upcoming';

    if (completed) completedCount += 1;
    else upcomingCount += 1;

    if (!completed && daysUntilStart >= 0 && daysUntilStart <= 7) {
      reminders.push({
        trip_id: trip.id,
        trip_name: trip.name,
        kind: 'upcoming_departure',
        message:
          daysUntilStart === 0
            ? `${trip.name} starts today!`
            : `${trip.name} (${trip.destination}) starts in ${daysUntilStart} day${
                daysUntilStart === 1 ? '' : 's'
              }.`,
      });
    }

    if (trip.estimated_budget > 0 && tripSpent >= trip.estimated_budget * 0.8) {
      const pct = Math.round((tripSpent / trip.estimated_budget) * 100);
      reminders.push({
        trip_id: trip.id,
        trip_name: trip.name,
        kind: 'budget_warning',
        message: `${trip.name} has used ${pct}% of its estimated budget (${tripSpent}/${trip.estimated_budget} ${trip.currency}).`,
      });
    }

    if (!completed && tripItineraryCount === 0) {
      reminders.push({
        trip_id: trip.id,
        trip_name: trip.name,
        kind: 'empty_itinerary',
        message: `${trip.name} doesn't have any itinerary activities yet.`,
      });
    }

    return {
      id: trip.id,
      name: trip.name,
      starting_location: trip.starting_location,
      destination: trip.destination,
      start_date: trip.start_date,
      end_date: trip.end_date,
      estimated_budget: Number(trip.estimated_budget) || 0,
      currency: trip.currency || 'INR',
      join_code: trip.join_code,
      my_role: roleByTrip.get(trip.id) || 'member',
      status,
      days_until_start: daysUntilStart,
      total_spent: Math.round(tripSpent * 100) / 100,
      my_total_paid: myBal?.totalPaid ?? 0,
      my_total_share: myBal?.totalShare ?? 0,
      my_net_balance: myBal?.netBalance ?? 0,
      member_count: activeMembers.length,
      members: activeMembers.map((m) => ({
        user_id: m.user_id,
        full_name: m.profile?.full_name || 'Member',
        role: m.role,
      })),
      itinerary_count: tripItineraryCount,
    };
  });

  return {
    userId,
    profile: { full_name: fullName, first_name: firstName, email },
    today: todayIso,
    totals: {
      trip_count: trips.length,
      upcoming_count: upcomingCount,
      completed_count: completedCount,
      total_expenditure: Math.round(totalExpenditure * 100) / 100,
      you_owe: Math.round(youOwe * 100) / 100,
      owed_to_you: Math.round(owedToYou * 100) / 100,
    },
    trips,
    reminders,
  };
}
