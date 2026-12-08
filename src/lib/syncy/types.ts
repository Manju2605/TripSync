import type { ExpenseCategory, SplitType } from '@/types/database';

export type SyncyMood = 'idle' | 'thinking' | 'waving' | 'celebrating';

export type SyncyActionType =
  | 'create_trip'
  | 'add_expense'
  | 'add_itinerary_item'
  | 'record_settlement'
  | 'invite_member';

export interface CreateTripProposalData {
  name: string;
  starting_location: string;
  destination: string;
  start_date: string;
  end_date: string;
  estimated_budget: number;
  description?: string;
}

export interface AddExpenseProposalData {
  trip_id: string;
  trip_name: string;
  title: string;
  amount: number;
  category: ExpenseCategory;
  paid_by: string;
  paid_by_name: string;
  expense_date: string;
  split_type: SplitType;
  participant_ids: string[];
  participant_names: string[];
  per_person_share: number;
  description?: string;
}

export interface AddItineraryProposalData {
  trip_id: string;
  trip_name: string;
  day_number: number;
  activity: string;
  location_name: string;
  address?: string;
  start_time?: string;
  estimated_cost: number;
  travel_duration_minutes?: number;
  notes?: string;
}

export interface RecordSettlementProposalData {
  trip_id: string;
  trip_name: string;
  from_user_id: string;
  from_name: string;
  to_user_id: string;
  to_name: string;
  amount: number;
  payment_method: string;
  notes?: string;
}

export interface InviteMemberProposalData {
  trip_id: string;
  trip_name: string;
  invited_email: string;
  join_code: string;
}

export type SyncyActionProposal =
  | {
      id: string;
      type: 'create_trip';
      title: string;
      summary: string;
      data: CreateTripProposalData;
    }
  | {
      id: string;
      type: 'add_expense';
      title: string;
      summary: string;
      data: AddExpenseProposalData;
    }
  | {
      id: string;
      type: 'add_itinerary_item';
      title: string;
      summary: string;
      data: AddItineraryProposalData;
    }
  | {
      id: string;
      type: 'record_settlement';
      title: string;
      summary: string;
      data: RecordSettlementProposalData;
    }
  | {
      id: string;
      type: 'invite_member';
      title: string;
      summary: string;
      data: InviteMemberProposalData;
    };

export interface WhatIfScenario {
  id: string;
  label: string;
  destination: string;
  travelers: number;
  days: number;
  hotelPerNight: number;
  transportTotal: number;
  foodPerPersonPerDay: number;
  activitiesTotal: number;
  totalEstimated: number;
  perPersonEstimated: number;
}

export type SyncyCommandResult =
  | {
      kind: 'trips_list';
      trips: Array<{
        id: string;
        name: string;
        destination: string;
        start_date: string;
        end_date: string;
        estimated_budget: number;
        total_spent: number;
        member_count: number;
      }>;
    }
  | {
      kind: 'balances';
      tripName: string;
      balances: Array<{
        name: string;
        paid: number;
        share: number;
        net: number;
      }>;
      transfers: Array<{
        from: string;
        to: string;
        amount: number;
      }>;
    }
  | {
      kind: 'budget';
      tripName: string;
      budget: number;
      spent: number;
      remaining: number;
      utilizationPct: number;
    }
  | {
      kind: 'spending';
      tripName: string;
      total: number;
      categories: Array<{ category: string; amount: number; pct: number }>;
    }
  | {
      kind: 'itinerary';
      tripName: string;
      items: Array<{
        day_number: number;
        start_time: string | null;
        activity: string;
        location_name: string;
        estimated_cost: number;
      }>;
    }
  | {
      kind: 'members';
      tripName: string;
      members: Array<{ name: string; role: string; email?: string }>;
    }
  | {
      kind: 'vault';
      tripName: string;
      documents: Array<{ title: string; category: string; is_shared: boolean }>;
    }
  | {
      kind: 'places';
      destination: string;
      places: Array<{
        name: string;
        rating: number | null;
        address: string;
      }>;
    }
  | {
      kind: 'weather';
      location: string;
      temperatureC: number;
      windKmh: number;
      condition: string;
    }
  | {
      kind: 'route';
      origin: string;
      destination: string;
      mapsUrl: string;
    }
  | {
      kind: 'locations';
      tripName: string;
      members: Array<{ name: string; is_sharing: boolean; updated_at: string }>;
    }
  | {
      kind: 'help';
      commands: Array<{
        name: string;
        category: string;
        syntax: string;
        description: string;
      }>;
    };

export interface SyncyChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  proposal?: SyncyActionProposal;
  proposalStatus?: 'pending' | 'confirmed' | 'cancelled';
  proposalResultMessage?: string;
  simulation?: WhatIfScenario;
  commandResult?: SyncyCommandResult;
  error?: boolean;
}

export type SyncyProviderName = 'gemini' | 'groq' | 'openai' | 'fallback';

export type ProviderErrorCategory =
  | 'transient'
  | 'rate_limit'
  | 'auth_config'
  | 'malformed';

export interface SyncyProviderHealthSnapshot {
  provider: Exclude<SyncyProviderName, 'fallback'>;
  configured: boolean;
  model: string;
  status: 'healthy' | 'degraded' | 'cooldown' | 'auth_error' | 'unconfigured';
  lastHttpStatus: number | null;
  lastErrorCategory: ProviderErrorCategory | null;
  lastFailureReason: string | null;
  lastLatencyMs: number | null;
  consecutiveFailures: number;
  cooldownUntil: number | null;
  lastCheckedAt: string | null;
}

export interface SyncyChatApiResponse {
  reply: string;
  provider: SyncyProviderName;
  model: string;
  aiConfigured: boolean;
  notice?: string;
  proposal?: SyncyActionProposal;
  simulation?: WhatIfScenario;
  commandResult?: SyncyCommandResult;
}
