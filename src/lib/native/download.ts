import { registerPlugin } from '@capacitor/core';
import { isCapacitorAndroid } from './platform';

interface TripSyncNativeDownloadPlugin {
  downloadFile(options: { url: string; fileName: string }): Promise<{
    downloadId: number;
    fileName: string;
  }>;
}

const TripSyncNative = registerPlugin<TripSyncNativeDownloadPlugin>('TripSyncScreenShare');

export async function downloadToAndroidLocalStorage(
  url: string,
  fileName: string
): Promise<boolean> {
  if (!isCapacitorAndroid()) return false;
  try {
    await TripSyncNative.downloadFile({ url, fileName });
    return true;
  } catch {
    return false;
  }
}
