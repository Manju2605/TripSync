import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { isCapacitorAndroid } from './platform';

interface TripSyncScreenSharePlugin {
  isSupported(): Promise<{ supported: boolean }>;
  startScreenShare(): Promise<{
    started: boolean;
    cancelled?: boolean;
    width?: number;
    height?: number;
  }>;
  stopScreenShare(): Promise<void>;
  addListener(
    eventName: 'screenFrame',
    listenerFunc: (data: { dataUrl: string; width: number; height: number }) => void
  ): Promise<PluginListenerHandle>;
  addListener(eventName: 'screenStopped', listenerFunc: () => void): Promise<PluginListenerHandle>;
}

const TripSyncScreenShare = registerPlugin<TripSyncScreenSharePlugin>('TripSyncScreenShare');

export interface NativeScreenShareSession {
  stream: MediaStream;
  stop: () => Promise<void>;
}

export async function isNativeScreenShareSupported(): Promise<boolean> {
  if (!isCapacitorAndroid()) return false;
  try {
    const res = await TripSyncScreenShare.isSupported();
    return Boolean(res?.supported);
  } catch {
    return false;
  }
}

export async function startNativeAndroidScreenShare(
  onSystemStopped?: () => void
): Promise<NativeScreenShareSession | null> {
  if (!isCapacitorAndroid()) return null;

  const res = await TripSyncScreenShare.startScreenShare();
  if (!res?.started) {
    if (res?.cancelled) {
      const cancelErr = new Error('Screen share cancelled.');
      cancelErr.name = 'NotAllowedError';
      throw cancelErr;
    }
    throw new Error('Could not start Android screen share.');
  }

  const width = res.width || 720;
  const height = res.height || 1280;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.style.position = 'fixed';
  canvas.style.top = '0';
  canvas.style.left = '0';
  canvas.style.width = '2px';
  canvas.style.height = '2px';
  canvas.style.opacity = '0.01';
  canvas.style.pointerEvents = 'none';
  canvas.style.zIndex = '-1';
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = '#09111e';
    ctx.fillRect(0, 0, width, height);
  }

  const stream = canvas.captureStream(10);
  let active = true;
  let lastDataUrl = '';

  // Keep captureStream alive with periodic redraws if screen is static
  const keepAlive = window.setInterval(() => {
    if (!active || !ctx) return;
    if (!lastDataUrl) {
      ctx.fillStyle = '#09111e';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    const track = stream.getVideoTracks()[0] as MediaStreamTrack & { requestFrame?: () => void };
    if (typeof track?.requestFrame === 'function') {
      track.requestFrame();
    }
  }, 250);

  const frameListener = await TripSyncScreenShare.addListener('screenFrame', (frame) => {
    if (!active || !ctx || !frame?.dataUrl) return;
    lastDataUrl = frame.dataUrl;
    const img = new Image();
    img.onload = () => {
      if (!active) return;
      if (canvas.width !== img.width || canvas.height !== img.height) {
        canvas.width = img.width;
        canvas.height = img.height;
      }
      ctx.drawImage(img, 0, 0);
      const track = stream.getVideoTracks()[0] as MediaStreamTrack & { requestFrame?: () => void };
      if (typeof track?.requestFrame === 'function') {
        track.requestFrame();
      }
    };
    img.src = frame.dataUrl;
  });

  const stopListener = await TripSyncScreenShare.addListener('screenStopped', () => {
    if (!active) return;
    active = false;
    void frameListener.remove();
    void stopListener.remove();
    onSystemStopped?.();
  });

  return {
    stream,
    stop: async () => {
      active = false;
      window.clearInterval(keepAlive);
      try {
        canvas.remove();
      } catch {
        // Ignore
      }
      try {
        await frameListener.remove();
        await stopListener.remove();
      } catch {
        // Ignore
      }
      try {
        await TripSyncScreenShare.stopScreenShare();
      } catch {
        // Ignore
      }
      stream.getTracks().forEach((t) => t.stop());
    },
  };
}
