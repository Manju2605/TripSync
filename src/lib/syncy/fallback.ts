import type { SupabaseClient } from '@supabase/supabase-js';
import type { SyncyUserContext } from '@/lib/syncy/context';
import type { SyncyChatApiResponse } from '@/lib/syncy/types';
import type { TurnToolExecutor } from '@/lib/syncy/providers/common';
import { formatCurrency } from '@/lib/utils';

function addDaysIso(baseIso: string, days: number): string {
  const dt = new Date(`${baseIso}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return baseIso;
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

/**
 * Extracts trip creation intent for offline/fallback resilience without writing to PostgreSQL.
 */
export function extractFallbackTripDraft(message: string, ctx: SyncyUserContext) {
  const namedMatch = message.match(
    /(?:named|called)\s+["']?([a-zA-Z0-9][a-zA-Z0-9\s\-]{1,50})["']?/i
  );
  const toMatch = message.match(
    /(?:trip|plan|create)\s+(?:to|for)\s+["']?([a-zA-Z0-9][a-zA-Z0-9\s\-]{1,50})["']?/i
  );

  const rawName = (namedMatch?.[1] || toMatch?.[1] || '').trim();
  const cleanName = rawName
    .replace(/\b(?:from|starting|on|for|with|to)\b.*$/i, '')
    .trim();

  if (!cleanName) return null;

  const fromMatch = message.match(
    /\bfrom\s+([a-zA-Z][a-zA-Z\s\-]{1,40}?)(?=\s+(?:starting|start|on|from|\d{4}-\d{2}-\d{2}|to|with|budget)\b|$)/i
  );
  const dateMatches = message.match(/\b\d{4}-\d{2}-\d{2}\b/g) || [];
  const budgetMatch = message.match(/\bbudget\s*(?:of|is|:)?\s*(?:₹|rs\.?|inr|\$)?\s*(\d[\d,]*)/i);

  const destination = cleanName;
  const start_date = dateMatches[0] || addDaysIso(ctx.today, 7);
  const end_date =
    dateMatches[1] && dateMatches[1] >= start_date
      ? dateMatches[1]
      : addDaysIso(start_date, 2);
  const starting_location =
    fromMatch?.[1]?.trim() || ctx.trips[0]?.starting_location || 'Home';
  const estimated_budget = budgetMatch
    ? Math.max(0, Number(budgetMatch[1].replace(/,/g, '')) || 10000)
    : 10000;

  return {
    name: cleanName.charAt(0).toUpperCase() + cleanName.slice(1),
    starting_location,
    destination: destination.charAt(0).toUpperCase() + destination.slice(1),
    start_date,
    end_date,
    estimated_budget,
  };
}

/**
 * Last-resort safeguard: if an LLM responds with "Here's your trip/expense preview — hit Confirm"
 * in plain text without invoking a prepare* tool, hydrate the confirmation proposal locally.
 */
export async function ensureActionProposalIfPromised(opts: {
  message: string;
  reply: string;
  ctx: SyncyUserContext;
  turnExecutor: TurnToolExecutor;
}): Promise<void> {
  const { message, reply, ctx, turnExecutor } = opts;
  if (turnExecutor.getLatestProposal()) return;

  const promisedCard = /(confirm\s*&|confirmation card|trip preview|expense preview|hit\s+\*{0,2}confirm|tap\s+\*{0,2}confirm)/i.test(
    reply
  );
  if (!promisedCard) return;

  const q = message.toLowerCase();
  if ((q.includes('add') || q.includes('create') || q.includes('plan')) && /\btrip\b/.test(q)) {
    const draft = extractFallbackTripDraft(message, ctx);
    if (draft) {
      await turnExecutor.executeTool('prepareTripCreation', draft);
      return;
    }
  }

  const amountMatch = message.match(/(?:₹|rs\.?|inr|\$)?\s*(\d[\d,]*(?:\.\d+)?)/i);
  const splitCountMatch = message.match(/(\d+)\s*(?:members?|people|friends|persons|ways)/i);
  if (
    (q.includes('add') || q.includes('log') || q.includes('record')) &&
    (q.includes('expense') || q.includes('hotel') || q.includes('food') || q.includes('cab')) &&
    amountMatch
  ) {
    const amount = Number(amountMatch[1].replace(/,/g, ''));
    const participantCount = splitCountMatch ? Number(splitCountMatch[1]) : undefined;
    const category = q.includes('hotel')
      ? 'Accommodation'
      : q.includes('food') || q.includes('dinner')
        ? 'Food'
        : q.includes('cab')
          ? 'Transportation'
          : 'Other';
    await turnExecutor.executeTool('prepareExpenseEntry', {
      title: q.includes('hotel') ? 'Hotel Stay' : `${category} Expense`,
      amount,
      category,
      participantCount,
    });
  }
}

/**
 * Grounded local fallback when upstream AI providers fail or quotas are exhausted.
 * Uses only authenticated TripSync data and confirmation-gated action previews.
 */
export async function runGroundedFallback(opts: {
  message: string;
  ctx: SyncyUserContext;
  supabase: SupabaseClient;
  notice: string;
  turnExecutor: TurnToolExecutor;
}): Promise<SyncyChatApiResponse> {
  const { message, ctx, notice, turnExecutor } = opts;
  const q = message.toLowerCase();
  const firstName = ctx.profile.first_name;

  // Preserve an already-prepared proposal if upstream failed during final text formatting
  const existingProposal = turnExecutor.getLatestProposal();
  if (existingProposal) {
    return {
      reply: `Got it, ${firstName}! Here's your confirmation card — review the details and confirm when ready:`,
      provider: 'fallback',
      model: 'tripsync-grounded-fallback',
      aiConfigured: false,
      notice,
      proposal: existingProposal,
      simulation: turnExecutor.getLatestSimulation(),
    };
  }

  // Trip creation intent ("Create a trip named Tirupati", "Add a trip to Goa")
  if (
    (q.includes('add') || q.includes('create') || q.includes('new') || q.includes('plan')) &&
    /\btrip\b/.test(q)
  ) {
    const draft = extractFallbackTripDraft(message, ctx);
    if (draft) {
      const res = await turnExecutor.executeTool('prepareTripCreation', draft);
      if (res.proposal) {
        return {
          reply: `Ready, ${firstName}! I prepared your **${draft.name}** trip card—review the dates or budget and click **Confirm** to save it:`,
          provider: 'fallback',
          model: 'tripsync-grounded-fallback',
          aiConfigured: false,
          notice,
          proposal: res.proposal,
        };
      }
    }
  }

  // Expense add / split intent with an amount
  const amountMatch = message.match(/(?:₹|rs\.?|inr|\$)?\s*(\d[\d,]*(?:\.\d+)?)/i);
  const splitCountMatch = message.match(/(\d+)\s*(?:members?|people|friends|persons|ways)/i);

  if (
    (q.includes('add') || q.includes('log') || q.includes('record')) &&
    (q.includes('expense') || q.includes('hotel') || q.includes('food') || q.includes('cab') || q.includes('split')) &&
    amountMatch
  ) {
    const amount = Number(amountMatch[1].replace(/,/g, ''));
    const participantCount = splitCountMatch ? Number(splitCountMatch[1]) : undefined;
    const category =
      q.includes('hotel') || q.includes('stay')
        ? 'Accommodation'
        : q.includes('food') || q.includes('dinner') || q.includes('lunch')
          ? 'Food'
          : q.includes('cab') || q.includes('flight') || q.includes('train')
            ? 'Transportation'
            : 'Other';
    const title = q.includes('hotel')
      ? 'Hotel Stay'
      : q.includes('dinner')
        ? 'Group Dinner'
        : q.includes('cab')
          ? 'Cab Ride'
          : `${category} Expense`;

    const res = await turnExecutor.executeTool('prepareExpenseEntry', {
      title,
      amount,
      category,
      participantCount,
    });
    if (res.proposal) {
      return {
        reply: `Got it, ${firstName}! Here's the expense preview — review and hit **Confirm & Add** when ready:`,
        provider: 'fallback',
        model: 'tripsync-grounded-fallback',
        aiConfigured: false,
        notice,
        proposal: res.proposal,
      };
    }
  }

  if (q.includes('what if') || q.includes('simulate') || q.includes('scenario')) {
    const res = await turnExecutor.executeTool('simulateWhatIf', {});
    return {
      reply: `Here's an interactive **What-If Simulator** for ${res.simulation?.destination || 'your trip'}. Adjust travelers, nights, or daily costs below without touching your actual expenses!`,
      provider: 'fallback',
      model: 'tripsync-grounded-fallback',
      aiConfigured: false,
      notice,
      simulation: res.simulation,
    };
  }

  if (q.includes('itinerary') || q.includes('schedule') || q.includes('activities')) {
    const res = await turnExecutor.executeTool('getTripItinerary', {});
    const out = res.output as {
      trip_name?: string;
      items?: Array<{ day_number: number; start_time?: string | null; activity: string; location_name: string }>;
      error?: string;
    };
    if (out.items && out.items.length > 0) {
      const list = out.items
        .slice(0, 6)
        .map(
          (i) =>
            `• **Day ${i.day_number}**${i.start_time ? ` (${i.start_time.slice(0, 5)})` : ''}: ${i.activity} — ${i.location_name}`
        )
        .join('\n');
      return {
        reply: `Itinerary for **${out.trip_name || 'your trip'}**:\n${list}`,
        provider: 'fallback',
        model: 'tripsync-grounded-fallback',
        aiConfigured: false,
        notice,
      };
    }
    return {
      reply: `No itinerary activities recorded yet for **${out.trip_name || 'your trip'}**.`,
      provider: 'fallback',
      model: 'tripsync-grounded-fallback',
      aiConfigured: false,
      notice,
    };
  }

  if (q.includes('upcoming') || q.includes('how many') || q.includes('trips')) {
    const upcoming = ctx.trips.filter((t) => t.status !== 'completed');
    if (upcoming.length === 0) {
      return {
        reply: `Hey ${firstName}! You currently have **0 upcoming trips** in TripSync. Want me to help you set up a new trip?`,
        provider: 'fallback',
        model: 'tripsync-grounded-fallback',
        aiConfigured: false,
        notice,
      };
    }
    const list = upcoming
      .map(
        (t) =>
          `• **${t.name}** (${t.destination}) — ${t.start_date} to ${t.end_date}, ${t.member_count} member(s), spent ${formatCurrency(t.total_spent)} / ${formatCurrency(t.estimated_budget)}`
      )
      .join('\n');
    return {
      reply: `You have **${upcoming.length} upcoming/ongoing trip${upcoming.length === 1 ? '' : 's'}**, ${firstName}:\n${list}`,
      provider: 'fallback',
      model: 'tripsync-grounded-fallback',
      aiConfigured: false,
      notice,
    };
  }

  if (q.includes('spent') || q.includes('expense') || q.includes('budget') || q.includes('owe') || q.includes('optimize')) {
    const summaryRes = await turnExecutor.executeTool('getExpenseSummary', {});
    const data = summaryRes.output as {
      total_spent: number;
      you_owe: number;
      owed_to_you: number;
      category_breakdown: Array<{ category: string; amount: number }>;
    };
    const cats =
      data.category_breakdown.length > 0
        ? data.category_breakdown
            .map((c) => `• **${c.category}**: ${formatCurrency(c.amount)}`)
            .join('\n')
        : '• No expenses recorded yet.';
    return {
      reply: `Here's your live spending snapshot, ${firstName}:\n• **Total across trips:** ${formatCurrency(data.total_spent)}\n• **You owe:** ${formatCurrency(data.you_owe)} · **Owed to you:** ${formatCurrency(data.owed_to_you)}\n\n**By category:**\n${cats}`,
      provider: 'fallback',
      model: 'tripsync-grounded-fallback',
      aiConfigured: false,
      notice,
    };
  }

  if (q.includes('nearby') || q.includes('places')) {
    const dest = ctx.trips[0]?.destination;
    if (!dest) {
      return {
        reply: `Tell me a city or create a trip first, and I'll look up places nearby for you!`,
        provider: 'fallback',
        model: 'tripsync-grounded-fallback',
        aiConfigured: false,
        notice,
      };
    }
    const placesRes = await turnExecutor.executeTool('searchNearbyPlaces', {
      destination: dest,
    });
    const out = placesRes.output as {
      configured?: boolean;
      places?: Array<{ name: string; rating: number | null; address: string }>;
      message?: string;
    };
    if (out.configured && out.places && out.places.length > 0) {
      const list = out.places
        .slice(0, 5)
        .map((p) => `• **${p.name}**${p.rating ? ` (${p.rating}★)` : ''} — ${p.address}`)
        .join('\n');
      return {
        reply: `Top spots around **${dest}**:\n${list}`,
        provider: 'fallback',
        model: 'tripsync-grounded-fallback',
        aiConfigured: false,
        notice,
      };
    }
    return {
      reply: out.message || `I couldn't fetch live places right now. Try the Explore Nearby page!`,
      provider: 'fallback',
      model: 'tripsync-grounded-fallback',
      aiConfigured: false,
      notice,
    };
  }

  if (q.includes('split') && amountMatch) {
    const amount = Number(amountMatch[1].replace(/,/g, ''));
    const count = splitCountMatch ? Number(splitCountMatch[1]) : ctx.trips[0]?.member_count || 2;
    const splitRes = await turnExecutor.executeTool('calculateExpenseSplit', {
      amount,
      participantCount: count,
    });
    const out = splitRes.output as { amount: number; participants: number; individual_share: number };
    return {
      reply: `Splitting **${formatCurrency(out.amount)}** equally across **${out.participants} people** comes to **${formatCurrency(out.individual_share)}** per person.`,
      provider: 'fallback',
      model: 'tripsync-grounded-fallback',
      aiConfigured: false,
      notice,
    };
  }

  const reminderText =
    ctx.reminders.length > 0
      ? `\n\n**Heads up:**\n${ctx.reminders.map((r) => `• ${r.message}`).join('\n')}`
      : '';

  return {
    reply: `Hey ${firstName}! You have **${ctx.totals.upcoming_count} upcoming trip(s)** and **${formatCurrency(ctx.totals.total_expenditure)}** in recorded expenses. Ask me to check trips, calculate splits, simulate a budget, or say e.g. *"Add a hotel expense of ₹1,500 split between 4 members"*.${reminderText}`,
    provider: 'fallback',
    model: 'tripsync-grounded-fallback',
    aiConfigured: false,
    notice,
  };
}
