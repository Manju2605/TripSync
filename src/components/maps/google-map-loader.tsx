'use client';

import { useEffect, useState } from 'react';

declare global {
  interface Window {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    google?: any;
    __googleMapsPromise?: Promise<void>;
  }
}

export function useGoogleMaps() {
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
  const isConfigured = Boolean(apiKey && !apiKey.includes('your-google'));
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isConfigured || !apiKey) return;
    if (window.google?.maps) {
      setLoaded(true);
      return;
    }

    if (!window.__googleMapsPromise) {
      window.__googleMapsPromise = new Promise<void>((resolve, reject) => {
        const script = document.createElement('script');
        script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(
          apiKey
        )}&libraries=places`;
        script.async = true;
        script.defer = true;
        script.onload = () => resolve();
        script.onerror = () => reject(new Error('Failed to load Google Maps JavaScript API.'));
        document.head.appendChild(script);
      });
    }

    window.__googleMapsPromise
      .then(() => setLoaded(true))
      .catch((err) => setError(err.message));
  }, [apiKey, isConfigured]);

  return { loaded, error, isConfigured };
}
