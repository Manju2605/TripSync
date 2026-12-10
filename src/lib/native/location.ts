import { Geolocation } from '@capacitor/geolocation';
import { isNativeApp } from './platform';

export interface NativeCoords {
  lat: number;
  lng: number;
  accuracy?: number;
}

export async function getNativeCurrentPosition(): Promise<NativeCoords> {
  if (isNativeApp()) {
    const perms = await Geolocation.checkPermissions();
    if (perms.location !== 'granted' && perms.coarseLocation !== 'granted') {
      const requested = await Geolocation.requestPermissions({
        permissions: ['location', 'coarseLocation'],
      });
      if (
        requested.location !== 'granted' &&
        requested.coarseLocation !== 'granted'
      ) {
        throw new Error('Location permission denied on Android device.');
      }
    }
    const pos = await Geolocation.getCurrentPosition({
      enableHighAccuracy: true,
      timeout: 10000,
    });
    return {
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      accuracy: pos.coords.accuracy,
    };
  }

  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('Geolocation is not supported by your browser.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        }),
      (err) => reject(new Error(err.message || 'Location permission denied.')),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  });
}

export async function watchNativePosition(
  onPosition: (coords: NativeCoords) => void,
  onError: (err: Error) => void
): Promise<() => void> {
  if (isNativeApp()) {
    const perms = await Geolocation.checkPermissions();
    if (perms.location !== 'granted' && perms.coarseLocation !== 'granted') {
      const requested = await Geolocation.requestPermissions({
        permissions: ['location', 'coarseLocation'],
      });
      if (
        requested.location !== 'granted' &&
        requested.coarseLocation !== 'granted'
      ) {
        onError(new Error('Location permission denied.'));
        return () => {};
      }
    }

    const watchId = await Geolocation.watchPosition(
      { enableHighAccuracy: true, timeout: 15000 },
      (pos, err) => {
        if (err) {
          onError(new Error(err.message || 'Location error'));
          return;
        }
        if (pos) {
          onPosition({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: pos.coords.accuracy,
          });
        }
      }
    );

    return () => {
      void Geolocation.clearWatch({ id: watchId });
    };
  }

  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    onError(new Error('Geolocation is not supported.'));
    return () => {};
  }

  const id = navigator.geolocation.watchPosition(
    (pos) =>
      onPosition({
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracy: pos.coords.accuracy,
      }),
    (err) => onError(new Error(err.message || 'Location permission denied.')),
    { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
  );

  return () => {
    navigator.geolocation.clearWatch(id);
  };
}
