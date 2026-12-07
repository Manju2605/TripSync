import { NextResponse } from 'next/server';

interface GooglePlaceResult {
  place_id: string;
  name: string;
  vicinity?: string;
  formatted_address?: string;
  rating?: number;
  user_ratings_total?: number;
  geometry: {
    location: { lat: number; lng: number };
  };
  opening_hours?: {
    open_now?: boolean;
  };
  photos?: Array<{ photo_reference: string }>;
  types?: string[];
}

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
  const destination = searchParams.get('destination') || '';
  const query = searchParams.get('query') || '';
  const type = searchParams.get('type') || 'tourist_attraction';
  const lat = searchParams.get('lat');
  const lng = searchParams.get('lng');

  try {
    let centerLat = lat ? parseFloat(lat) : null;
    let centerLng = lng ? parseFloat(lng) : null;

    // Geocode destination if coordinates were not provided
    if ((centerLat === null || centerLng === null) && destination) {
      const geoUrl = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(
        destination
      )}&key=${apiKey}`;
      const geoRes = await fetch(geoUrl);
      const geoData = await geoRes.json();

      if (geoData.status === 'OK' && geoData.results?.[0]?.geometry?.location) {
        centerLat = geoData.results[0].geometry.location.lat;
        centerLng = geoData.results[0].geometry.location.lng;
      }
    }

    let placesUrl = '';
    if (query.trim()) {
      const searchText = destination ? `${query} in ${destination}` : query;
      placesUrl = `https://maps.googleapis.com/maps/api/place/textsearch/json?query=${encodeURIComponent(
        searchText
      )}&key=${apiKey}`;
    } else if (centerLat !== null && centerLng !== null) {
      const primaryType = type.split(',')[0];
      placesUrl = `https://maps.googleapis.com/maps/api/place/nearbysearch/json?location=${centerLat},${centerLng}&radius=12000&type=${encodeURIComponent(
        primaryType
      )}&key=${apiKey}`;
    } else {
      return NextResponse.json(
        { error: 'Provide either a destination or coordinates.' },
        { status: 400 }
      );
    }

    const res = await fetch(placesUrl);
    const data = await res.json();

    if (data.status !== 'OK' && data.status !== 'ZERO_RESULTS') {
      return NextResponse.json(
        { error: data.error_message || `Google Places returned status: ${data.status}` },
        { status: 502 }
      );
    }

    const places = ((data.results || []) as GooglePlaceResult[]).map((p) => ({
      place_id: p.place_id,
      name: p.name,
      address: p.formatted_address || p.vicinity || '',
      rating: p.rating ?? null,
      user_ratings_total: p.user_ratings_total ?? 0,
      lat: p.geometry.location.lat,
      lng: p.geometry.location.lng,
      open_now: p.opening_hours?.open_now ?? null,
      photo_reference: p.photos?.[0]?.photo_reference ?? null,
      types: p.types ?? [],
    }));

    return NextResponse.json({
      center: centerLat !== null && centerLng !== null ? { lat: centerLat, lng: centerLng } : null,
      places,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to query Google Places.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
