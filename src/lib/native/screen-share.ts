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
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = '#09111e';
    ctx.fillRect(0, 0, width, height);
  }

  const stream = canvas.captureStream(10);
  let active = true;

  const frameListener = await TripSyncScreenShare.addListener('screenFrame', (frame) => {
    if (!active || !ctx || !frame?.dataUrl) return;
    const img = new Image();
    img.onload = () => {
      if (!active) return;
      if (canvas.width !== img.width || canvas.height !== img.height) {
        canvas.width = img.width;
        canvas.height = img.height;
      }
      ctx.drawImage(img, 0, 0);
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
