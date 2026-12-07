import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCurrency(amount: number, currency = 'INR'): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    maximumFractionDigits: 2,
    minimumFractionDigits: safeAmount % 1 === 0 ? 0 : 2,
  }).format(safeAmount);
}

export function generateJoinCode(prefix = 'TRIP'): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `${prefix}-${code}`;
}

/**
 * Haversine distance between two WGS84 coordinates in meters.
 */
export function calculateDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

/**
 * Extracts a 11-char YouTube video ID from standard, short, or embed URLs.
 */
export function extractYouTubeId(urlOrId: string): string | null {
  const trimmed = urlOrId.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  try {
    const url = new URL(trimmed);
    if (url.hostname.includes('youtu.be')) {
      const id = url.pathname.replace('/', '').slice(0, 11);
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    const v = url.searchParams.get('v');
    if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
    const match = url.pathname.match(/\/(embed|shorts|live|v)\/([a-zA-Z0-9_-]{11})/);
    if (match) return match[2];
  } catch {
    return null;
  }
  return null;
}

export type MediaSourceType = 'youtube' | 'audio' | 'video' | 'embed';

export interface ParsedMediaSource {
  type: MediaSourceType;
  idOrUrl: string;
  src: string;
  title: string;
  thumbnailUrl: string;
  providerLabel: string;
}

/**
 * Parses any media URL or YouTube ID into a playable Watch Party source
 * (YouTube, Spotify, SoundCloud, Vimeo, Dailymotion, direct MP3/MP4/WebM, or generic embed).
 */
export function parseMediaSource(rawInput: string): ParsedMediaSource | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  const ytId = extractYouTubeId(trimmed);
  if (ytId) {
    return {
      type: 'youtube',
      idOrUrl: ytId,
      src: ytId,
      title: `YouTube Track (${ytId})`,
      thumbnailUrl: `https://i.ytimg.com/vi/${ytId}/mqdefault.jpg`,
      providerLabel: 'YouTube',
    };
  }

  let normalized = trimmed;
  if (!/^https?:\/\//i.test(normalized) && normalized.includes('.')) {
    normalized = `https://${normalized}`;
  }

  let url: URL;
  try {
    url = new URL(normalized);
  } catch {
    return null;
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;

  const pathname = url.pathname.toLowerCase();
  const host = url.hostname.toLowerCase();
  const fileName = decodeURIComponent(url.pathname.split('/').pop() || host);

  // Direct audio files
  if (/\.(mp3|wav|ogg|m4a|aac|flac|opus)$/i.test(pathname)) {
    return {
      type: 'audio',
      idOrUrl: url.toString(),
      src: url.toString(),
      title: fileName || 'Audio Stream',
      thumbnailUrl: '',
      providerLabel: 'Audio',
    };
  }

  // Direct video files
  if (/\.(mp4|webm|mov|m4v|ogv|m3u8)$/i.test(pathname)) {
    return {
      type: 'video',
      idOrUrl: url.toString(),
      src: url.toString(),
      title: fileName || 'Video Stream',
      thumbnailUrl: '',
      providerLabel: 'Video',
    };
  }

  // Spotify
  if (host.includes('spotify.com')) {
    const spMatch = url.pathname.match(/\/(track|album|playlist|episode|show)\/([a-zA-Z0-9]+)/);
    if (spMatch) {
      return {
        type: 'embed',
        idOrUrl: url.toString(),
        src: `https://open.spotify.com/embed/${spMatch[1]}/${spMatch[2]}?utm_source=generator`,
        title: `Spotify ${spMatch[1].charAt(0).toUpperCase() + spMatch[1].slice(1)}`,
        thumbnailUrl: '',
        providerLabel: 'Spotify',
      };
    }
  }

  // SoundCloud
  if (host.includes('soundcloud.com')) {
    return {
      type: 'embed',
      idOrUrl: url.toString(),
      src: `https://w.soundcloud.com/player/?url=${encodeURIComponent(
        url.toString()
      )}&auto_play=true&visual=true`,
      title: fileName && fileName !== '/' ? fileName.replace(/-/g, ' ') : 'SoundCloud Track',
      thumbnailUrl: '',
      providerLabel: 'SoundCloud',
    };
  }

  // Vimeo
  if (host.includes('vimeo.com')) {
    const vimeoId = url.pathname.replace(/^\/+/, '').split('/')[0];
    if (/^\d+$/.test(vimeoId)) {
      return {
        type: 'embed',
        idOrUrl: url.toString(),
        src: `https://player.vimeo.com/video/${vimeoId}?autoplay=1`,
        title: `Vimeo Video (${vimeoId})`,
        thumbnailUrl: '',
        providerLabel: 'Vimeo',
      };
    }
  }

  // Dailymotion
  if (host.includes('dailymotion.com') || host.includes('dai.ly')) {
    const dmMatch = url.pathname.match(/\/(?:video\/)?([a-zA-Z0-9]+)/);
    if (dmMatch) {
      return {
        type: 'embed',
        idOrUrl: url.toString(),
        src: `https://www.dailymotion.com/embed/video/${dmMatch[1]}?autoplay=1`,
        title: `Dailymotion (${dmMatch[1]})`,
        thumbnailUrl: '',
        providerLabel: 'Dailymotion',
      };
    }
  }

  // Any other valid HTTP/HTTPS link
  return {
    type: 'embed',
    idOrUrl: url.toString(),
    src: url.toString(),
    title: fileName && fileName !== '/' ? fileName : host,
    thumbnailUrl: '',
    providerLabel: host.replace(/^www\./, ''),
  };
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function getInitials(name?: string | null): string {
  if (!name) return 'U';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
