import type { ItineraryItem, Trip, TripMember } from '@/types/database';

export type DestinationKind = 'trip_origin' | 'trip_destination' | 'itinerary' | 'curated';

export interface MultiverseDestination {
  id: string;
  name: string;
  region: string;
  country: string;
  lat: number;
  lng: number;
  kind: DestinationKind;
  tagline: string;
  description: string;
  highlights: string[];
  bestSeason: string;
  accentColor: string;
}

export interface MultiverseBuildResult {
  trip: Trip;
  destinations: MultiverseDestination[];
  originDestination?: MultiverseDestination;
  primaryDestination?: MultiverseDestination;
  itineraryItems: ItineraryItem[];
}

export type MultiverseConnectionStatus =
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'disconnected';

export interface MultiversePeer {
  userId: string;
  name: string;
  avatarUrl?: string | null;
  color: string;
  lat: number;
  lng: number;
  focusedDestinationName?: string | null;
  lastSeenAt: number;
  isSelf?: boolean;
}

export interface MultiverseFeedEvent {
  id: string;
  text: string;
  color: string;
  timestamp: number;
}

export type MultiverseActiveMember = Pick<TripMember, 'user_id' | 'role' | 'status' | 'profile'>;
