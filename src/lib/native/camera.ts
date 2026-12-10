import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { isNativeApp } from './platform';

function dataUrlToFile(dataUrl: string, filename: string): File {
  const [header, base64] = dataUrl.split(',');
  const mimeMatch = header.match(/data:(.*?);base64/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new File([bytes], filename, { type: mime });
}

export async function captureOrPickImage(filenamePrefix = 'capture'): Promise<File | null> {
  if (!isNativeApp()) return null;
  try {
    const perms = await Camera.checkPermissions();
    if (perms.camera !== 'granted' || perms.photos !== 'granted') {
      await Camera.requestPermissions({ permissions: ['camera', 'photos'] });
    }
    const photo = await Camera.getPhoto({
      quality: 85,
      allowEditing: false,
      resultType: CameraResultType.DataUrl,
      source: CameraSource.Prompt,
      width: 1600,
    });
    if (!photo.dataUrl) return null;
    const ext = photo.format || 'jpg';
    return dataUrlToFile(photo.dataUrl, `${filenamePrefix}-${Date.now()}.${ext}`);
  } catch {
    return null;
  }
}
