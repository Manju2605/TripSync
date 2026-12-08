import type { SupabaseClient } from '@supabase/supabase-js';
import { differenceInDays, parseISO } from 'date-fns';
import { createAdminClient } from '@/lib/supabase/server';
import type { SyncyTripSummary, SyncyUserContext } from '@/lib/syncy/context';
import { executeSyncyTool } from '@/lib/syncy/tools';
import {
  ACTIVE_SYNCY_COMMANDS,
  findSyncyCommand,
  type SyncyCommandDefinition,
} from '@/lib/syncy/commands/registry';
import {
  parseExpenseArgs,
  parseRouteArgs,
  parseSettleArgs,
  parseSlashCommand,
  parseSplitArgs,
  suggestSimilarCommands,
} from '@/lib/syncy/commands/parser';
import type { SyncyChatApiResponse } from '@/lib/syncy/types';
import { EXPENSE_CATEGORIES } from '@/constants';
import { formatCurrency } from '@/lib/utils';
import type { ExpenseCategory } from '@/types/database';

function resolveTrip(ctx: SyncyUserContext, query?: string): SyncyTripSummary | undefined {
  if (ctx.trips.length === 0) return undefined;
  if (!query?.trim()) return ctx.trips[0];
  const q = query.trim().toLowerCase();
  return (
    ctx.trips.find(
      (t) =>
        t.name.toLowerCase().includes(q) || t.destination.toLowerCase().includes(q)
    ) || ctx.trips[0]
  );
}

function inferCategoryFromTitle(title: string): ExpenseCategory {
  const lower = title.toLowerCase();
  if (/hotel|stay|room|resort|hostel|lodge/.test(lower)) return 'Accommodation';
  if (/food|dinner|lunch|breakfast|snack|coffee|tea|meal|restaurant/.test(lower)) return 'Food';
  if (/cab|taxi|uber|ola|bus|train|flight|auto|metro|rickshaw/.test(lower))
    return 'Transportation';
  if (/fuel|petrol|diesel|gas/.test(lower)) return 'Fuel';
  if (/ticket|entry|darshan|museum|park|pass/.test(lower)) return 'Tickets';
  if (/shop|souvenir|gift|clothes/.test(lower)) return 'Shopping';
  if (/movie|show|club|game|entertainment/.test(lower)) return 'Entertainment';
  return EXPENSE_CATEGORIES[EXPENSE_CATEGORIES.length - 1];
}

function weatherCodeLabel(code: number): string {
  if (code === 0) return 'Clear sky';
  if (code <= 3) return 'Partly cloudy';
  if (code <= 48) return 'Foggy';
  if (code <= 67) return 'Rainy';
  if (code <= 77) return 'Snow';
  if (code <= 82) return 'Rain showers';
  if (code >= 95) return 'Thunderstorm';
  return 'Mild';
}

export interface CommandExecutionOutcome {
  handled: boolean;
  response?: SyncyChatApiResponse;
  aiPromptOverride?: string;
}

export async function executeSlashCommand(params: {
  rawInput: string;
  ctx: SyncyUserContext;
  supabase: SupabaseClient;
}): Promise<CommandExecutionOutcome> {
  const parsed = parseSlashCommand(params.rawInput);
  if (!parsed) return { handled: false };

  const { commandName, rawArgs } = parsed;
  const cmdDef: SyncyCommandDefinition | undefined = findSyncyCommand(commandName);

  const baseMeta = {
    provider: 'fallback' as const,
    model: 'tripsync-command-engine',
    aiConfigured: true,
  };

  if (!cmdDef) {
    const suggestions = suggestSimilarCommands(commandName);
    const sugText = suggestions.map((s) => `• \`/${s.name}\` — ${s.description}`).join('\n');
    return {
      handled: true,
      response: {
        ...baseMeta,
        reply: `Unknown command \`/${commandName}\`.\n\n**Did you mean:**\n${sugText}\n\nType \`/help\` to see all available commands.`,
      },
    };
  }

  // Enforce trip membership for member-scoped commands
  const activeTrip = resolveTrip(params.ctx, rawArgs);
  if (cmdDef.permission === 'member' && !activeTrip) {
    return {
      handled: true,
      response: {
        ...baseMeta,
        reply: `You don't have an active trip yet for \`/${cmdDef.name}\`. Create a trip or join one with a code first, or try \`/trips\`.`,
      },
    };
  }

  // AI-powered commands build structured prompts for the AI orchestrator
  if (cmdDef.requiresAI) {
    const tripLabel = activeTrip
      ? `"${activeTrip.name}" (${activeTrip.destination}, ${activeTrip.start_date} to ${activeTrip.end_date}, budget ${formatCurrency(activeTrip.estimated_budget)}, spent ${formatCurrency(activeTrip.total_spent)})`
      : 'the user’s current trip';

    if (commandName === 'discover') {
      const dest = rawArgs.trim() || activeTrip?.destination || '';
      if (!dest) {
        return {
          handled: true,
          response: {
            ...baseMeta,
            reply: 'Which destination would you like to discover? Example: `/discover Tirupati`',
          },
        };
      }
      const placesRes = await executeSyncyTool(
        'searchNearbyPlaces',
        { destination: dest, query: rawArgs.trim() || undefined },
        params.ctx,
        params.supabase
      );
      const out = placesRes.output as {
        configured?: boolean;
        places?: Array<{ name: string; rating: number | null; address: string }>;
        message?: string;
      };
      if (out.configured && out.places && out.places.length > 0) {
        return {
          handled: true,
          response: {
            ...baseMeta,
            reply: `Here are top places around **${dest}**:`,
            commandResult: {
              kind: 'places',
              destination: dest,
              places: out.places.slice(0, 6),
            },
          },
        };
      }
      return {
        handled: true,
        response: {
          ...baseMeta,
          reply: out.message || `No live places found for **${dest}**.`,
        },
      };
    }

    const promptMap: Record<string, string> = {
      optimize: `Analyze the itinerary for ${tripLabel} (focus: ${rawArgs || 'full trip'}). Call getTripItinerary first, then propose a better route and time-ordered schedule without modifying the database unless the user confirms a specific item.`,
      repair: `Inspect the itinerary for ${tripLabel} (focus: ${rawArgs || 'all days'}). Call getTripItinerary, detect any timing gaps, overlaps, or missing stops, and suggest clean alternatives.`,
      forecast: `Estimate future trip expenditure for ${tripLabel} (focus: ${rawArgs || 'overall budget'}). Call getExpenseSummary and getTripItinerary, then provide a realistic remaining cost forecast.`,
      autopilot: `Review readiness for ${tripLabel}. Check getTravelReminders, getExpenseSummary, getPendingSettlements, and getTripItinerary, then give 3–5 concrete proactive next steps.`,
      recap: `Generate a structured trip recap for ${tripLabel}. Call getTripDetails, getExpenseSummary, getPendingSettlements, and getTripItinerary and summarize highlights, total spending, and settlement status.`,
    };

    return {
      handled: false,
      aiPromptOverride: promptMap[commandName] || params.rawInput,
    };
  }

  // Deterministic Commands
  switch (commandName) {
    case 'help': {
      if (rawArgs) {
        const specific = findSyncyCommand(rawArgs);
        if (specific) {
          return {
            handled: true,
            response: {
              ...baseMeta,
              reply: `**/${specific.name}** (${specific.category})\n${specific.description}\n• Syntax: \`${specific.syntax}\`\n• Example: \`${specific.example}\``,
            },
          };
        }
      }
      return {
        handled: true,
        response: {
          ...baseMeta,
          reply: 'Here are all active Syncy commands:',
          commandResult: {
            kind: 'help',
            commands: ACTIVE_SYNCY_COMMANDS.map((c) => ({
              name: c.name,
              category: c.category,
              syntax: c.syntax,
              description: c.description,
            })),
          },
        },
      };
    }

    case 'trips': {
      return {
        handled: true,
        response: {
          ...baseMeta,
          reply:
            params.ctx.trips.length === 0
              ? 'You have no trips yet. Create one or join a trip with an invite code!'
              : `You are part of **${params.ctx.trips.length} trip(s)**:`,
          commandResult:
            params.ctx.trips.length > 0
              ? {
                  kind: 'trips_list',
                  trips: params.ctx.trips.map((t) => ({
                    id: t.id,
                    name: t.name,
                    destination: t.destination,
                    start_date: t.start_date,
                    end_date: t.end_date,
                    estimated_budget: t.estimated_budget,
                    total_spent: t.total_spent,
                    member_count: t.member_count,
                  })),
                }
              : undefined,
        },
      };
    }

    case 'balance': {
      const res = await executeSyncyTool(
        'getPendingSettlements',
        { tripId: activeTrip!.id },
        params.ctx,
        params.supabase
      );
      const out = res.output as {
        trips: Array<{
          trip_name: string;
          balances: Array<{ name: string; paid: number; share: number; net: number }>;
          transfers: Array<{ from: string; to: string; amount: number }>;
        }>;
      };
      const t = out.trips?.[0];
      return {
        handled: true,
        response: {
          ...baseMeta,
          reply: `Balances & settlements for **${activeTrip!.name}**:`,
          commandResult: {
            kind: 'balances',
            tripName: activeTrip!.name,
            balances: t?.balances || [],
            transfers: t?.transfers || [],
          },
        },
      };
    }

    case 'budget': {
      const remaining = activeTrip!.estimated_budget - activeTrip!.total_spent;
      const utilizationPct =
        activeTrip!.estimated_budget > 0
          ? Math.round((activeTrip!.total_spent / activeTrip!.estimated_budget) * 100)
          : 0;
      return {
        handled: true,
        response: {
          ...baseMeta,
          reply: `Budget status for **${activeTrip!.name}**:`,
          commandResult: {
            kind: 'budget',
            tripName: activeTrip!.name,
            budget: activeTrip!.estimated_budget,
            spent: activeTrip!.total_spent,
            remaining,
            utilizationPct,
          },
        },
      };
    }

    case 'spending': {
      const res = await executeSyncyTool(
        'getTripExpenses',
        { tripId: activeTrip!.id },
        params.ctx,
        params.supabase
      );
      const out = res.output as {
        total: number;
        by_category: Record<string, number>;
      };
      const total = out.total || 0;
      const categories = Object.entries(out.by_category || {})
        .map(([category, amount]) => ({
          category,
          amount,
          pct: total > 0 ? Math.round((amount / total) * 100) : 0,
        }))
        .sort((a, b) => b.amount - a.amount);

      return {
        handled: true,
        response: {
          ...baseMeta,
          reply:
            categories.length === 0
              ? `No expenses recorded yet for **${activeTrip!.name}**.`
              : `Category breakdown for **${activeTrip!.name}**:`,
          commandResult: {
            kind: 'spending',
            tripName: activeTrip!.name,
            total,
            categories,
          },
        },
      };
    }

    case 'members': {
      const res = await executeSyncyTool(
        'getTripMembers',
        { tripId: activeTrip!.id },
        params.ctx,
        params.supabase
      );
      const out = res.output as {
        members?: Array<{ name: string; role: string; email?: string }>;
      };
      return {
        handled: true,
        response: {
          ...baseMeta,
          reply: `Active members in **${activeTrip!.name}** (${out.members?.length || 0}):`,
          commandResult: {
            kind: 'members',
            tripName: activeTrip!.name,
            members: out.members || [],
          },
        },
      };
    }

    case 'itinerary': {
      const res = await executeSyncyTool(
        'getTripItinerary',
        { tripId: activeTrip!.id },
        params.ctx,
        params.supabase
      );
      const out = res.output as {
        items?: Array<{
          day_number: number;
          start_time: string | null;
          activity: string;
          location_name: string;
          estimated_cost: number;
        }>;
      };
      let items = out.items || [];

      const argLower = rawArgs.toLowerCase();
      let filterLabel = '';
      if (argLower.includes('tomorrow')) {
        const tomorrow = new Date(Date.now() + 86400000);
        const start = parseISO(activeTrip!.start_date);
        const dayNum = Math.max(1, differenceInDays(tomorrow, start) + 1);
        items = items.filter((i) => i.day_number === dayNum);
        filterLabel = ` (Day ${dayNum} — Tomorrow)`;
      } else {
        const dayMatch = argLower.match(/day\s*(\d+)/);
        if (dayMatch) {
          const dayNum = parseInt(dayMatch[1], 10);
          items = items.filter((i) => i.day_number === dayNum);
          filterLabel = ` (Day ${dayNum})`;
        }
      }

      return {
        handled: true,
        response: {
          ...baseMeta,
          reply:
            items.length === 0
              ? `No itinerary items found for **${activeTrip!.name}**${filterLabel}.`
              : `Itinerary for **${activeTrip!.name}**${filterLabel}:`,
          commandResult: {
            kind: 'itinerary',
            tripName: activeTrip!.name,
            items,
          },
        },
      };
    }

    case 'destination': {
      return {
        handled: true,
        response: {
          ...baseMeta,
          reply: `**${activeTrip!.name}**\n• Route: ${activeTrip!.starting_location} → **${activeTrip!.destination}**\n• Dates: ${activeTrip!.start_date} to ${activeTrip!.end_date}\n• Invite Code: \`${activeTrip!.join_code}\``,
        },
      };
    }

    case 'vault': {
      const { data: docs } = await params.supabase
        .from('documents')
        .select('title, category, is_shared')
        .eq('trip_id', activeTrip!.id)
        .order('created_at', { ascending: false })
        .limit(15);

      return {
        handled: true,
        response: {
          ...baseMeta,
          reply:
            !docs || docs.length === 0
              ? `Travel Vault is empty for **${activeTrip!.name}**.`
              : `Documents in **${activeTrip!.name}** Travel Vault (${docs.length}):`,
          commandResult: {
            kind: 'vault',
            tripName: activeTrip!.name,
            documents: (docs || []) as Array<{
              title: string;
              category: string;
              is_shared: boolean;
            }>,
          },
        },
      };
    }

    case 'where': {
      const { data: locs } = await params.supabase
        .from('locations')
        .select('is_sharing, updated_at, profile:profiles(full_name)')
        .eq('trip_id', activeTrip!.id);

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const formatted = ((locs || []) as any[]).map((l) => ({
        name: l.profile?.full_name || 'Member',
        is_sharing: Boolean(l.is_sharing),
        updated_at: l.updated_at,
      }));

      return {
        handled: true,
        response: {
          ...baseMeta,
          reply:
            formatted.length === 0
              ? `No members have shared live locations in **${activeTrip!.name}** yet.`
              : `Live location status for **${activeTrip!.name}**:`,
          commandResult: {
            kind: 'locations',
            tripName: activeTrip!.name,
            members: formatted,
          },
        },
      };
    }

    case 'route': {
      const parsedRoute = parseRouteArgs(rawArgs);
      if (parsedRoute.error || !parsedRoute.origin || !parsedRoute.destination) {
        return {
          handled: true,
          response: { ...baseMeta, reply: parsedRoute.error || 'Invalid route.' },
        };
      }
      const mapsUrl = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(
        parsedRoute.origin
      )}&destination=${encodeURIComponent(parsedRoute.destination)}`;
      return {
        handled: true,
        response: {
          ...baseMeta,
          reply: `Route from **${parsedRoute.origin}** to **${parsedRoute.destination}**:`,
          commandResult: {
            kind: 'route',
            origin: parsedRoute.origin,
            destination: parsedRoute.destination,
            mapsUrl,
          },
        },
      };
    }

    case 'weather': {
      const city = rawArgs.trim() || activeTrip?.destination;
      if (!city) {
        return {
          handled: true,
          response: {
            ...baseMeta,
            reply: 'Please specify a city. Example: `/weather Tirupati`',
          },
        };
      }
      try {
        const geoRes = await fetch(
          `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
            city
          )}&count=1&language=en&format=json`
        );
        const geo = await geoRes.json();
        const place = geo?.results?.[0];
        if (!place) {
          return {
            handled: true,
            response: { ...baseMeta, reply: `Could not find weather coordinates for "${city}".` },
          };
        }
        const wRes = await fetch(
          `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,wind_speed_10m,weather_code`
        );
        const wData = await wRes.json();
        const cur = wData?.current;
        return {
          handled: true,
          response: {
            ...baseMeta,
            reply: `Live weather for **${place.name}**:`,
            commandResult: {
              kind: 'weather',
              location: `${place.name}${place.country ? `, ${place.country}` : ''}`,
              temperatureC: cur?.temperature_2m ?? 0,
              windKmh: cur?.wind_speed_10m ?? 0,
              condition: weatherCodeLabel(cur?.weather_code ?? 0),
            },
          },
        };
      } catch {
        return {
          handled: true,
          response: {
            ...baseMeta,
            reply: `Weather service is temporarily unreachable for "${city}".`,
          },
        };
      }
    }

    case 'split': {
      const parsedSplit = parseSplitArgs(rawArgs);
      if (parsedSplit.error || !parsedSplit.amount) {
        return {
          handled: true,
          response: { ...baseMeta, reply: parsedSplit.error || 'Invalid split.' },
        };
      }
      const res = await executeSyncyTool(
        'calculateExpenseSplit',
        { amount: parsedSplit.amount, participantCount: parsedSplit.count },
        params.ctx,
        params.supabase
      );
      const out = res.output as { amount: number; participants: number; individual_share: number };
      return {
        handled: true,
        response: {
          ...baseMeta,
          reply: `Splitting **${formatCurrency(out.amount)}** equally across **${out.participants} people** = **${formatCurrency(out.individual_share)}** per person.`,
        },
      };
    }

    case 'expense': {
      const parsedExp = parseExpenseArgs(rawArgs);
      if (parsedExp.error || !parsedExp.amount || !parsedExp.title) {
        return {
          handled: true,
          response: { ...baseMeta, reply: parsedExp.error || 'Invalid expense.' },
        };
      }
      const category = inferCategoryFromTitle(parsedExp.title);
      const res = await executeSyncyTool(
        'prepareExpenseEntry',
        {
          tripId: activeTrip!.id,
          title: parsedExp.title,
          amount: parsedExp.amount,
          category,
          participantCount: parsedExp.splitCount,
        },
        params.ctx,
        params.supabase
      );
      return {
        handled: true,
        response: {
          ...baseMeta,
          reply: `Expense preview ready for **${activeTrip!.name}** — please confirm below to save:`,
          proposal: res.proposal,
        },
      };
    }

    case 'settle': {
      const parsedSettle = parseSettleArgs(rawArgs);
      if (parsedSettle.error || !parsedSettle.amount || !parsedSettle.memberQuery) {
        return {
          handled: true,
          response: { ...baseMeta, reply: parsedSettle.error || 'Invalid settlement.' },
        };
      }
      const res = await executeSyncyTool(
        'prepareSettlement',
        {
          tripId: activeTrip!.id,
          amount: parsedSettle.amount,
          toMemberName: parsedSettle.memberQuery,
        },
        params.ctx,
        params.supabase
      );
      if (!res.proposal) {
        const errOut = res.output as { error?: string };
        return {
          handled: true,
          response: {
            ...baseMeta,
            reply: errOut.error || `Could not match member "${parsedSettle.memberQuery}".`,
          },
        };
      }
      return {
        handled: true,
        response: {
          ...baseMeta,
          reply: `Settlement preview ready — confirm below to record:`,
          proposal: res.proposal,
        },
      };
    }

    case 'poll': {
      const parts = rawArgs.split('|').map((s) => s.trim()).filter(Boolean);
      if (parts.length < 3) {
        return {
          handled: true,
          response: {
            ...baseMeta,
            reply:
              'Usage: `/poll <question> | <option 1> | <option 2>`\nExample: `/poll Dinner tonight? | Biryani | Pizza`',
          },
        };
      }
      const [question, ...options] = parts;
      const admin = createAdminClient();
      const { data: existingBlob } = await admin.storage
        .from('travel-vault')
        .download(`_chat/${activeTrip!.id}.json`);
      let existingMsgs: unknown[] = [];
      if (existingBlob) {
        try {
          const parsedMsgs = JSON.parse(await existingBlob.text());
          if (Array.isArray(parsedMsgs)) existingMsgs = parsedMsgs;
        } catch {
          existingMsgs = [];
        }
      }

      const pollMsg = {
        id: crypto.randomUUID(),
        trip_id: activeTrip!.id,
        user_id: params.ctx.userId,
        sender_name: params.ctx.profile.full_name,
        sender_avatar: null,
        message: question,
        message_type: 'poll',
        poll: {
          question,
          allowMultiple: false,
          options: options.slice(0, 6).map((text, idx) => ({
            id: `opt-${idx}-${Date.now()}`,
            text,
            votes: [],
          })),
        },
        read_by: [],
        created_at: new Date().toISOString(),
      };

      const nextBlob = new Blob([JSON.stringify([...existingMsgs.slice(-199), pollMsg])], {
        type: 'application/json',
      });
      await admin.storage.from('travel-vault').upload(`_chat/${activeTrip!.id}.json`, nextBlob, {
        upsert: true,
        contentType: 'application/json',
      });

      return {
        handled: true,
        response: {
          ...baseMeta,
          reply: `Poll **"${question}"** posted to **${activeTrip!.name}** Group Chat! Open **Group Chat** to vote.`,
        },
      };
    }

    case 'announce':
    case 'checkin': {
      if (!rawArgs.trim()) {
        return {
          handled: true,
          response: {
            ...baseMeta,
            reply:
              commandName === 'announce'
                ? 'What would you like to announce? Example: `/announce Bus leaves at 6:30 AM`'
                : 'Where are you checking in? Example: `/checkin Reached Tirupati station`',
          },
        };
      }
      const { data: memRows } = await params.supabase
        .from('trip_members')
        .select('user_id')
        .eq('trip_id', activeTrip!.id)
        .eq('status', 'active');

      const otherIds = (memRows || [])
        .map((m) => m.user_id as string)
        .filter((id) => id !== params.ctx.userId);

      if (otherIds.length > 0) {
        await params.supabase.from('notifications').insert(
          otherIds.map((uid) => ({
            user_id: uid,
            trip_id: activeTrip!.id,
            type: 'itinerary_updated',
            title:
              commandName === 'announce'
                ? `Announcement · ${activeTrip!.name}`
                : `Check-In · ${activeTrip!.name}`,
            message:
              commandName === 'announce'
                ? `${params.ctx.profile.full_name}: ${rawArgs.trim()}`
                : `${params.ctx.profile.full_name} checked in: ${rawArgs.trim()}`,
            link: `/trips/${activeTrip!.id}`,
            is_read: false,
          }))
        );
      }

      return {
        handled: true,
        response: {
          ...baseMeta,
          reply:
            commandName === 'announce'
              ? `Announcement sent to **${otherIds.length} trip member(s)** in **${activeTrip!.name}**.`
              : `Check-in shared with **${otherIds.length} trip member(s)** in **${activeTrip!.name}**: *"${rawArgs.trim()}"*`,
        },
      };
    }

    default:
      return { handled: false };
  }
}
