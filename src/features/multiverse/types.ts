import type { ItineraryItem, Trip } from '@/types/database';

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
