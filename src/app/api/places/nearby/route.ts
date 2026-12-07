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
    const places = rawPlaces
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
      }));

    const center =
      places.length > 0 ? { lat: places[0].lat, lng: places[0].lng } : null;

    return NextResponse.json({ center, places });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to query Google Places.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
