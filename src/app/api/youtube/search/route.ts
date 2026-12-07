import { NextResponse } from 'next/server';

interface YouTubeSearchItem {
  id: { videoId: string };
  snippet: {
    title: string;
    channelTitle: string;
    thumbnails: {
      medium?: { url: string };
      default?: { url: string };
    };
  };
}

export async function GET(request: Request) {
  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey || apiKey.includes('your-youtube')) {
    return NextResponse.json(
      {
        error: 'YOUTUBE_API_KEY is not configured. You can still paste any YouTube video URL directly.',
        code: 'MISSING_API_KEY',
      },
      { status: 503 }
    );
  }

  const { searchParams } = new URL(request.url);
  const q = searchParams.get('q')?.trim();
  if (!q) {
    return NextResponse.json({ error: 'Search query is required.' }, { status: 400 });
  }

  try {
    const url = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoEmbeddable=true&maxResults=8&q=${encodeURIComponent(
      q
    )}&key=${apiKey}`;

    const res = await fetch(url);
    const data = await res.json();

    if (!res.ok) {
      return NextResponse.json(
        { error: data.error?.message || 'YouTube search failed.' },
        { status: res.status }
      );
    }

    const items = ((data.items || []) as YouTubeSearchItem[]).map((item) => ({
      videoId: item.id.videoId,
      title: item.snippet.title,
      channelTitle: item.snippet.channelTitle,
      thumbnailUrl:
        item.snippet.thumbnails.medium?.url || item.snippet.thumbnails.default?.url || '',
    }));

    return NextResponse.json({ items });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'YouTube search failed.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
