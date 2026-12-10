import { Share } from '@capacitor/share';
import { Clipboard } from '@capacitor/clipboard';
import { isNativeApp } from './platform';
import { triggerHaptic } from './haptics';

export async function nativeCopy(text: string): Promise<boolean> {
  try {
    if (isNativeApp()) {
      await Clipboard.write({ string: text });
      void triggerHaptic('light');
      return true;
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function nativeReadClipboard(): Promise<string | null> {
  try {
    if (isNativeApp()) {
      const res = await Clipboard.read();
      return res?.value?.trim() || null;
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard?.readText) {
      const text = await navigator.clipboard.readText();
      return text?.trim() || null;
    }
    return null;
  } catch {
    return null;
  }
}

export async function nativeShare(options: {
  title: string;
  text: string;
  url?: string;
}): Promise<'shared' | 'copied' | 'cancelled'> {
  try {
    if (isNativeApp()) {
      await Share.share({
        title: options.title,
        text: options.text,
        url: options.url,
        dialogTitle: options.title,
      });
      void triggerHaptic('light');
      return 'shared';
    }
    if (typeof navigator !== 'undefined' && navigator.share) {
      await navigator.share({
        title: options.title,
        text: options.text,
        url: options.url,
      });
      return 'shared';
    }
    const fallback = [options.text, options.url].filter(Boolean).join('\n');
    const copied = await nativeCopy(fallback);
    return copied ? 'copied' : 'cancelled';
  } catch {
    return 'cancelled';
  }
}
