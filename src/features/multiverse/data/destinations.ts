import type { ItineraryItem, PlaceSuggestion, Trip } from '@/types/database';
import type {
  DestinationBiome,
  MultiverseBuildResult,
  MultiverseDestination,
  MultiversePin,
  NearbyExplorationSpot,
} from '@/features/multiverse/types';
import { haversineKm } from '@/features/multiverse/utils/geo';

export const CURATED_DESTINATIONS: MultiverseDestination[] = [
  {
    id: 'curated-hyderabad',
    name: 'Hyderabad',
    region: 'Telangana',
    country: 'India',
    lat: 17.385,
    lng: 78.4867,
    kind: 'curated',
    tagline: 'City of Pearls, Tech & Heritage',
    description:
      'Historic Charminar arches, Golconda Fort sunsets, and iconic Hyderabadi biryani hubs.',
    highlights: ['Charminar', 'Golconda Fort', 'Hussain Sagar'],
    bestSeason: 'Oct – Feb',
    accentColor: '#38bdf8',
  },
  {
    id: 'curated-tirupati',
    name: 'Tirupati',
    region: 'Andhra Pradesh',
    country: 'India',
    lat: 13.6288,
    lng: 79.4192,
    kind: 'curated',
    tagline: 'Sacred Hills of Tirumala',
    description:
      'Misty Eastern Ghats hills, ancient temple architecture, and scenic forest drives.',
    highlights: ['Tirumala Hills', 'Kapila Theertham', 'Talakona Falls'],
    bestSeason: 'Sep – Mar',
    accentColor: '#22d3ee',
  },
  {
    id: 'curated-manali',
    name: 'Manali',
    region: 'Himachal Pradesh',
    country: 'India',
    lat: 32.2432,
    lng: 77.1892,
    kind: 'curated',
    tagline: 'Snow Peaks & Solang Pines',
    description:
      'Alpine valleys, wooden cafes in Old Manali, and snowy mountain passes.',
    highlights: ['Solang Valley', 'Hadimba Temple', 'Atal Tunnel'],
    bestSeason: 'Dec – Jun',
    accentColor: '#2dd4bf',
  },
  {
    id: 'curated-goa',
    name: 'Goa',
    region: 'Konkan Coast',
    country: 'India',
    lat: 15.2993,
    lng: 74.124,
    kind: 'curated',
    tagline: 'Golden Shores & Coastal Vibes',
    description:
      'Palm-fringed beaches, Portuguese heritage quarters, and sunset cliffside cafes.',
    highlights: ['Anjuna Cliffs', 'Fontainhas', 'Dudhsagar Falls'],
    bestSeason: 'Nov – Feb',
    accentColor: '#38bdf8',
  },
  {
    id: 'curated-jaipur',
    name: 'Jaipur',
    region: 'Rajasthan',
    country: 'India',
    lat: 26.9124,
    lng: 75.7873,
    kind: 'curated',
    tagline: 'The Pink City Palaces',
    description:
      'Sandstone forts overlooking royal courtyards, bazaars, and starry desert skies.',
    highlights: ['Amber Fort', 'Hawa Mahal', 'Nahargarh Sunset'],
    bestSeason: 'Oct – Mar',
    accentColor: '#f59e0b',
  },
  {
    id: 'curated-munnar',
    name: 'Munnar',
    region: 'Kerala',
    country: 'India',
    lat: 10.0889,
    lng: 77.0595,
    kind: 'curated',
    tagline: 'Emerald Tea Plantations',
    description:
      'Rolling mist-covered tea estates, waterfalls, and cool Western Ghats trails.',
    highlights: ['Top Station', 'Eravikulam Park', 'Mattupetty Dam'],
    bestSeason: 'Sep – May',
    accentColor: '#10b981',
  },
  {
    id: 'curated-tokyo',
    name: 'Tokyo',
    region: 'Kanto',
    country: 'Japan',
    lat: 35.6762,
    lng: 139.6503,
    kind: 'curated',
    tagline: 'Neon Skylines & Quiet Shrines',
    description:
      'Blend of futuristic Shibuya crossroads, serene Meiji forest paths, and late-night ramen.',
    highlights: ['Shibuya Sky', 'Senso-ji', 'Shinjuku Gyoen'],
    bestSeason: 'Mar – May, Oct – Nov',
    accentColor: '#818cf8',
  },
  {
    id: 'curated-paris',
    name: 'Paris',
    region: 'Île-de-France',
    country: 'France',
    lat: 48.8566,
    lng: 2.3522,
    kind: 'curated',
    tagline: 'Boulevards, Art & Twilight Seine',
    description:
      'Iconic river walks, historic art districts, and illuminated evening landmarks.',
    highlights: ['Eiffel Tower', 'Montmartre', 'Louvre Courtyard'],
    bestSeason: 'Apr – Jun, Sep – Oct',
    accentColor: '#a855f7',
  },
  {
    id: 'curated-bali',
    name: 'Bali',
    region: 'Lesser Sunda',
    country: 'Indonesia',
    lat: -8.4095,
    lng: 115.1889,
    kind: 'curated',
    tagline: 'Terraced Jungles & Ocean Cliffs',
    description:
      'Volcanic peaks, Ubud rice terraces, and turquoise surf bays.',
    highlights: ['Ubud Terraces', 'Uluwatu Temple', 'Nusa Penida'],
    bestSeason: 'May – Sep',
    accentColor: '#2dd4bf',
  },
  {
    id: 'curated-zermatt',
    name: 'Swiss Alps',
    region: 'Valais',
    country: 'Switzerland',
    lat: 46.0207,
    lng: 7.7491,
    kind: 'curated',
    tagline: 'Glacier Railways & Alpine Peaks',
    description:
      'Car-free alpine villages beneath the Matterhorn and scenic panoramic rail routes.',
    highlights: ['Matterhorn', 'Gornergrat', 'Glacier Express'],
    bestSeason: 'Dec – Apr, Jun – Sep',
    accentColor: '#38bdf8',
  },
  {
    id: 'curated-santorini',
    name: 'Santorini',
    region: 'Cyclades',
    country: 'Greece',
    lat: 36.3932,
    lng: 25.4615,
    kind: 'curated',
    tagline: 'Aegean Caldera Sunsets',
    description:
      'Whitewashed cliffside paths overlooking volcanic islands and deep blue waters.',
    highlights: ['Oia Cliffs', 'Fira Trail', 'Red Beach'],
    bestSeason: 'May – Oct',
    accentColor: '#38bdf8',
  },
  {
    id: 'curated-reykjavik',
    name: 'Reykjavik',
    region: 'Capital Region',
    country: 'Iceland',
    lat: 64.1466,
    lng: -21.9426,
    kind: 'curated',
    tagline: 'Aurora Skies & Volcanic Coast',
    description:
      'Geothermal lagoons, black-sand shores, and northern lights horizons.',
    highlights: ['Golden Circle', 'Hallgrimskirkja', 'Blue Lagoon'],
    bestSeason: 'Sep – Mar, Jun – Aug',
    accentColor: '#2dd4bf',
  },
];

const EXTRA_CITY_COORDS: Record<string, { lat: number; lng: number; country: string }> = {
  bangalore: { lat: 12.9716, lng: 77.5946, country: 'India' },
  bengaluru: { lat: 12.9716, lng: 77.5946, country: 'India' },
  mumbai: { lat: 19.076, lng: 72.8777, country: 'India' },
  delhi: { lat: 28.6139, lng: 77.209, country: 'India' },
  chennai: { lat: 13.0827, lng: 80.2707, country: 'India' },
  kolkata: { lat: 22.5726, lng: 88.3639, country: 'India' },
  kochi: { lat: 9.9312, lng: 76.2673, country: 'India' },
  udaipur: { lat: 24.5854, lng: 73.7125, country: 'India' },
  ladakh: { lat: 34.1526, lng: 77.5771, country: 'India' },
  leh: { lat: 34.1526, lng: 77.5771, country: 'India' },
  shimla: { lat: 31.1048, lng: 77.1734, country: 'India' },
  dilsukhnagar: { lat: 17.3685, lng: 78.5247, country: 'India' },
  warangal: { lat: 17.9689, lng: 79.5941, country: 'India' },
  araku: { lat: 18.3273, lng: 82.8775, country: 'India' },
  london: { lat: 51.5072, lng: -0.1276, country: 'United Kingdom' },
  dubai: { lat: 25.2048, lng: 55.2708, country: 'UAE' },
  singapore: { lat: 1.3521, lng: 103.8198, country: 'Singapore' },
  newyork: { lat: 40.7128, lng: -74.006, country: 'USA' },
};

function findCoordsByName(
  placeName: string
): { lat: number; lng: number; country: string } | null {
  const normalized = placeName.trim().toLowerCase();
  if (!normalized) return null;

  const curated = CURATED_DESTINATIONS.find(
    (d) =>
      normalized.includes(d.name.toLowerCase()) ||
      d.name.toLowerCase().includes(normalized)
  );
  if (curated) {
    return { lat: curated.lat, lng: curated.lng, country: curated.country };
  }

  for (const [key, coords] of Object.entries(EXTRA_CITY_COORDS)) {
    if (normalized.includes(key)) {
      return coords;
    }
  }
  return null;
}

/**
 * Builds the Multiverse destination dataset anchored on the active trip's origin,
 * primary destination, geo-tagged itinerary items, and curated global destinations.
 */
export function buildMultiverseDestinations(
  trip: Trip,
  itineraryItems: ItineraryItem[],
  placeSuggestions: PlaceSuggestion[] = []
): MultiverseBuildResult {
  const destinations: MultiverseDestination[] = [];

  // 1. Trip Destination
  const destLookup = findCoordsByName(trip.destination);
  const destLat = trip.destination_lat ?? destLookup?.lat ?? 17.385;
  const destLng = trip.destination_lng ?? destLookup?.lng ?? 78.4867;

  const primaryDestination: MultiverseDestination = {
    id: `trip-dest-${trip.id}`,
    name: trip.destination,
    region: trip.name,
    country: destLookup?.country || 'Trip Destination',
    lat: destLat,
    lng: destLng,
    kind: 'trip_destination',
    tagline: `Primary destination for ${trip.name}`,
    description:
      trip.description?.trim() ||
      `Explore ${trip.destination} ahead of your ${trip.start_date} – ${trip.end_date} trip.`,
    highlights: [
      `Dates: ${trip.start_date} to ${trip.end_date}`,
      `Budget: ${trip.estimated_budget} ${trip.currency}`,
    ],
    bestSeason: `${trip.start_date} – ${trip.end_date}`,
    accentColor: '#22d3ee',
  };
  destinations.push(primaryDestination);

  // 2. Trip Starting Location
  const originLookup = findCoordsByName(trip.starting_location);
  let originDestination: MultiverseDestination | undefined;
  if (trip.starting_lat != null && trip.starting_lng != null) {
    originDestination = {
      id: `trip-origin-${trip.id}`,
      name: trip.starting_location,
      region: 'Departure Hub',
      country: originLookup?.country || 'Origin',
      lat: trip.starting_lat,
      lng: trip.starting_lng,
      kind: 'trip_origin',
      tagline: `Starting point for ${trip.name}`,
      description: `Departure hub before heading toward ${trip.destination}.`,
      highlights: ['Departure Point'],
      bestSeason: trip.start_date,
      accentColor: '#10b981',
    };
  } else if (originLookup) {
    originDestination = {
      id: `trip-origin-${trip.id}`,
      name: trip.starting_location,
      region: 'Departure Hub',
      country: originLookup.country,
      lat: originLookup.lat,
      lng: originLookup.lng,
      kind: 'trip_origin',
      tagline: `Starting point for ${trip.name}`,
      description: `Departure hub before heading toward ${trip.destination}.`,
      highlights: ['Departure Point'],
      bestSeason: trip.start_date,
      accentColor: '#10b981',
    };
  }
  if (originDestination) {
    const tooClose =
      Math.abs(originDestination.lat - primaryDestination.lat) < 0.05 &&
      Math.abs(originDestination.lng - primaryDestination.lng) < 0.05;
    if (!tooClose) {
      destinations.push(originDestination);
    }
  }

  // 3. Geo-tagged itinerary stops for this trip
  for (const item of itineraryItems) {
    if (item.latitude != null && item.longitude != null) {
      destinations.push({
        id: `itin-${item.id}`,
        name: item.location_name,
        region: `Day ${item.day_number}`,
        country: trip.destination,
        lat: item.latitude,
        lng: item.longitude,
        kind: 'itinerary',
        tagline: item.activity,
        description: item.description || item.address || `Planned for Day ${item.day_number}.`,
        highlights: [
          `Day ${item.day_number}${item.start_time ? ` · ${item.start_time.slice(0, 5)}` : ''}`,
        ],
        bestSeason: `Day ${item.day_number}`,
        accentColor: '#f59e0b',
      });
    }
  }

  // 4. Add curated global hubs that don't duplicate trip locations
  for (const curated of CURATED_DESTINATIONS) {
    const overlapsExisting = destinations.some(
      (d) =>
        d.name.toLowerCase() === curated.name.toLowerCase() ||
        (Math.abs(d.lat - curated.lat) < 0.4 && Math.abs(d.lng - curated.lng) < 0.4)
    );
    if (!overlapsExisting) {
      destinations.push(curated);
    }
  }

  return {
    trip,
    destinations,
    originDestination,
    primaryDestination,
    itineraryItems,
    placeSuggestions,
  };
}

/**
 * Classifies a destination into a procedural 3D biome archetype for Phase 4 exploration.
 */
export function inferDestinationBiome(dest: MultiverseDestination): DestinationBiome {
  const hay = `${dest.name} ${dest.region} ${dest.country} ${dest.tagline} ${dest.description}`.toLowerCase();
  if (
    /(goa|bali|santorini|beach|coast|island|ocean|lagoon|bay|sea|kochi|aegean|shore)/.test(hay)
  ) {
    return 'coastal';
  }
  if (
    /(manali|alps|matterhorn|shimla|ladakh|leh|snow|glacier|alpine|peak|mountain|reykjavik|araku)/.test(
      hay
    )
  ) {
    return 'alpine';
  }
  if (
    /(tokyo|singapore|dubai|london|new york|newyork|shibuya|skyline|neon|metropolis|bangalore|mumbai|delhi)/.test(
      hay
    )
  ) {
    return 'metropolis';
  }
  return 'heritage';
}

/**
 * Gathers nearby saved trip itinerary items, saved place suggestions, shared pins,
 * and curated highlights around the destination being explored.
 */
export function buildNearbyExplorationSpots({
  destination,
  itineraryItems,
  placeSuggestions,
  pins,
}: {
  destination: MultiverseDestination;
  itineraryItems: ItineraryItem[];
  placeSuggestions: PlaceSuggestion[];
  pins: MultiversePin[];
}): NearbyExplorationSpot[] {
  const spots: NearbyExplorationSpot[] = [];
  const seenNames = new Set<string>();

  const pushUnique = (spot: NearbyExplorationSpot) => {
    const key = spot.name.trim().toLowerCase();
    if (!key || seenNames.has(key)) return;
    seenNames.add(key);
    spots.push(spot);
  };

  for (const pin of pins) {
    const distanceKm = haversineKm(destination.lat, destination.lng, pin.lat, pin.lng);
    const samePlaceName =
      pin.destination_name?.toLowerCase() === destination.name.toLowerCase();
    if (distanceKm <= 220 || samePlaceName) {
      pushUnique({
        id: `spot-pin-${pin.id}`,
        name: pin.title,
        subtitle: pin.description || `Shared pin by ${pin.creatorName || 'Member'}`,
        source: 'pin',
        lat: pin.lat,
        lng: pin.lng,
        distanceKm,
        category: pin.category,
        accentColor: pin.color,
      });
    }
  }

  for (const s of placeSuggestions) {
    const distanceKm = haversineKm(destination.lat, destination.lng, s.latitude, s.longitude);
    if (distanceKm <= 180) {
      pushUnique({
        id: `spot-sug-${s.id}`,
        name: s.name,
        subtitle: s.address || s.category || 'Saved Trip Place',
        source: 'suggestion',
        lat: s.latitude,
        lng: s.longitude,
        distanceKm,
        category: 'spot',
        accentColor: '#34d399',
      });
    }
  }

  for (const item of itineraryItems) {
    if (item.latitude == null || item.longitude == null) continue;
    const distanceKm = haversineKm(
      destination.lat,
      destination.lng,
      item.latitude,
      item.longitude
    );
    if (distanceKm <= 180) {
      pushUnique({
        id: `spot-itin-${item.id}`,
        name: item.location_name,
        subtitle: `Day ${item.day_number} · ${item.activity}`,
        source: 'itinerary',
        lat: item.latitude,
        lng: item.longitude,
        distanceKm,
        category: 'activity',
        accentColor: '#fbbf24',
      });
    }
  }

  // Fill out spatial scene anchors with destination highlights placed cleanly around center
  destination.highlights.forEach((highlight, index) => {
    const angle = (index / Math.max(1, destination.highlights.length)) * Math.PI * 2;
    const offsetLat = destination.lat + Math.sin(angle) * 0.018;
    const offsetLng = destination.lng + Math.cos(angle) * 0.018;
    pushUnique({
      id: `spot-hi-${destination.id}-${index}`,
      name: highlight,
      subtitle: `Featured highlight in ${destination.name}`,
      source: 'highlight',
      lat: Math.round(offsetLat * 10000) / 10000,
      lng: Math.round(offsetLng * 10000) / 10000,
      distanceKm: 2 + index,
      category: 'viewpoint',
      accentColor: destination.accentColor,
    });
  });

  return spots.slice(0, 10);
}
