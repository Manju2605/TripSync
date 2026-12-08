import { NextResponse } from 'next/server';

interface NewPlaceResult {
  id: string;
  displayName?: { text: string };
  formattedAddress?: string;
  rating?: number;
  userRatingCount?: number;
  location?: { latitude: number; longitude: number };
  regularOpeningHours?: { openNow?: boolean };
  photos?: Array<{ name: string }>;
  types?: string[];
}

const TYPE_TO_QUERY: Record<string, string> = {
  tourist_attraction: 'tourist attractions',
  'hindu_temple,place_of_worship': 'temples and shrines',
  restaurant: 'restaurants',
  lodging: 'hotels',
  shopping_mall: 'shopping malls and markets',
  park: 'parks and gardens',
  museum: 'historical places and museums',
  'amusement_park,night_club': 'entertainment and amusement parks',
};

export async function GET(request: Request) {
  const apiKey = process.env.GOOGLE_PLACES_API_KEY || process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
  if (!apiKey || apiKey.includes('your-google')) {
    return NextResponse.json(
      {
        error: 'Google Places API key is not configured.',
        code: 'MISSING_API_KEY',
      },
      { status: 503 }
    );
  }

  const { searchParams } = new URL(request.url);
  const destination = searchParams.get('destination')?.trim() || '';
  const query = searchParams.get('query')?.trim() || '';
  const type = searchParams.get('type') || 'tourist_attraction';
  const originLatRaw = searchParams.get('originLat');
  const originLngRaw = searchParams.get('originLng');
  const originLat = originLatRaw !== null ? Number(originLatRaw) : NaN;
  const originLng = originLngRaw !== null ? Number(originLngRaw) : NaN;
  const hasOrigin = Number.isFinite(originLat) && Number.isFinite(originLng);

  const categoryText = TYPE_TO_QUERY[type] || type.replace(/_/g, ' ');
  const textQuery = query
    ? destination
      ? `${query} in ${destination}`
      : query
    : destination
      ? `${categoryText} in ${destination}`
      : categoryText;

  if (!textQuery.trim()) {
    return NextResponse.json(
      { error: 'Provide a destination or search query.' },
      { status: 400 }
    );
  }

  try {
    const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask':
          'places.id,places.displayName,places.formattedAddress,places.rating,places.userRatingCount,places.location,places.regularOpeningHours,places.photos,places.types',
      },
      body: JSON.stringify({
        textQuery,
        maxResultCount: 18,
      }),
    });

    const data = await res.json();

    if (!res.ok) {
      return NextResponse.json(
        {
          error:
            data?.error?.message || `Google Places API (New) returned status ${res.status}`,
        },
        { status: res.status }
      );
    }

    const rawPlaces = (data.places || []) as NewPlaceResult[];
    const basePlaces = rawPlaces
      .filter((p) => p.location)
      .map((p) => ({
        place_id: p.id,
        name: p.displayName?.text || 'Unnamed Place',
        address: p.formattedAddress || '',
        rating: p.rating ?? null,
        user_ratings_total: p.userRatingCount ?? 0,
        lat: p.location!.latitude,
        lng: p.location!.longitude,
        open_now: p.regularOpeningHours?.openNow ?? null,
        photo_reference: p.photos?.[0]?.name ?? null,
        types: p.types ?? [],
        distance_meters: null as number | null,
        duration_text: null as string | null,
      }));

    let center: { lat: number; lng: number } | null = null;
    if (hasOrigin) {
      center = { lat: originLat, lng: originLng };
    } else if (destination) {
      // Geocode the trip destination itself so the first search result isn't 0 m away from itself
      try {
        const destRes = await fetch('https://places.googleapis.com/v1/places:searchText', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': apiKey,
            'X-Goog-FieldMask': 'places.location',
          },
          body: JSON.stringify({ textQuery: destination, maxResultCount: 1 }),
        });
        if (destRes.ok) {
          const destData = await destRes.json();
          const loc = destData?.places?.[0]?.location;
          if (loc) center = { lat: loc.latitude, lng: loc.longitude };
        }
      } catch {
        // Fallback below
      }
    }
    if (!center && basePlaces.length > 0) {
      center = { lat: basePlaces[0].lat, lng: basePlaces[0].lng };
    }

    // Try Google Routes API (Distance Matrix v2) when we have an origin and places
    if (center && basePlaces.length > 0) {
      try {
        const matrixRes = await fetch(
          'https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Goog-Api-Key': apiKey,
              'X-Goog-FieldMask': 'originIndex,destinationIndex,distanceMeters,duration,condition',
            },
            body: JSON.stringify({
              origins: [
                {
                  waypoint: {
                    location: { latLng: { latitude: center.lat, longitude: center.lng } },
                  },
                },
              ],
              destinations: basePlaces.map((p) => ({
                waypoint: {
                  location: { latLng: { latitude: p.lat, longitude: p.lng } },
                },
              })),
              travelMode: 'DRIVE',
            }),
          }
        );

        if (matrixRes.ok) {
          const matrixText = await matrixRes.text();
          const parsed = JSON.parse(matrixText);
          const entries = Array.isArray(parsed) ? parsed : [];
          for (const entry of entries) {
            const idx = entry?.destinationIndex;
            if (typeof idx === 'number' && basePlaces[idx]) {
              if (typeof entry.distanceMeters === 'number') {
                basePlaces[idx].distance_meters = entry.distanceMeters;
              }
              if (typeof entry.duration === 'string' && entry.duration.endsWith('s')) {
                const secs = parseInt(entry.duration.slice(0, -1), 10);
                if (Number.isFinite(secs) && secs > 0) {
                  const mins = Math.max(1, Math.round(secs / 60));
                  basePlaces[idx].duration_text =
                    mins >= 60
                      ? `${Math.floor(mins / 60)} hr ${mins % 60} min`
                      : `${mins} min`;
                }
              }
            }
          }
        }
      } catch {
        // Gracefully fall back to client-side Haversine distance if Routes API is not enabled
      }
    }

    return NextResponse.json({ center, places: basePlaces });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to query Google Places.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
