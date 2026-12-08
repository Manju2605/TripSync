import type { ItineraryItem, PlaceSuggestion, Trip, TripMember } from '@/types/database';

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
  placeSuggestions: PlaceSuggestion[];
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

export type MultiversePinCategory = 'spot' | 'stay' | 'food' | 'viewpoint' | 'activity';

export interface MultiversePin {
  id: string;
  trip_id: string;
  created_by: string;
  title: string;
  description: string;
  destination_name: string | null;
  category: MultiversePinCategory;
  lat: number;
  lng: number;
  color: string;
  created_at: string;
  creatorName?: string;
}

export interface MultiversePinDraft {
  title: string;
  description: string;
  destination_name?: string | null;
  category: MultiversePinCategory;
  lat: number;
  lng: number;
  color?: string;
}

export type MultiversePinPersistenceMode = 'checking' | 'postgres' | 'realtime-session';

export type DestinationBiome = 'coastal' | 'alpine' | 'heritage' | 'metropolis';

export interface NearbyExplorationSpot {
  id: string;
  name: string;
  subtitle: string;
  source: 'itinerary' | 'suggestion' | 'pin' | 'highlight';
  lat: number;
  lng: number;
  distanceKm: number;
  category?: MultiversePinCategory;
  accentColor: string;
}
