import { NextResponse } from 'next/server';

export async function GET(request: Request) {
  const apiKey = process.env.GOOGLE_PLACES_API_KEY || process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
  if (!apiKey) {
    return new NextResponse('Missing API key', { status: 503 });
  }

  const { searchParams } = new URL(request.url);
  const ref = searchParams.get('ref');
  if (!ref) {
    return new NextResponse('Missing photo reference', { status: 400 });
  }

  const googleUrl = ref.startsWith('places/')
    ? `https://places.googleapis.com/v1/${ref}/media?maxWidthPx=600&key=${encodeURIComponent(
        apiKey
      )}`
    : `https://maps.googleapis.com/maps/api/place/photo?maxwidth=600&photo_reference=${encodeURIComponent(
        ref
      )}&key=${apiKey}`;

  const upstream = await fetch(googleUrl);
  if (!upstream.ok) {
    return new NextResponse('Failed to fetch photo', { status: upstream.status });
  }

  const buffer = await upstream.arrayBuffer();
  return new NextResponse(buffer, {
    headers: {
      'Content-Type': upstream.headers.get('Content-Type') || 'image/jpeg',
      'Cache-Control': 'public, max-age=86400',
    },
  });
}
