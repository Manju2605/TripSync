'use client';

import React, { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useTheme } from 'next-themes';
import { App as CapApp } from '@capacitor/app';
import { Network } from '@capacitor/network';
import { StatusBar, Style } from '@capacitor/status-bar';
import { SplashScreen } from '@capacitor/splash-screen';
import { PushNotifications } from '@capacitor/push-notifications';
import { WifiOff, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { isCapacitorAndroid, isNativeApp } from '@/lib/native/platform';
import { triggerHaptic } from '@/lib/native/haptics';

const ALLOWED_DEEP_LINK_HOSTS = new Set(['tripsync-479.netlify.app', 'localhost']);

function extractSafeRoute(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'tripsync:') {
      const combined = `/${parsed.host}${parsed.pathname}${parsed.search}`.replace(/\/+/g, '/');
      return combined.startsWith('/') ? combined : `/${combined}`;
    }
    if (
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      ALLOWED_DEEP_LINK_HOSTS.has(parsed.hostname)
    ) {
      return `${parsed.pathname}${parsed.search}` || '/dashboard';
    }
    return null;
  } catch {
    return null;
  }
}

export function AndroidRuntime() {
  const router = useRouter();
  const pathname = usePathname();
  const { resolvedTheme } = useTheme();
  const [offline, setOffline] = useState(false);
  const lastBackPressRef = useRef<number>(0);

  // Sync Android StatusBar with active light/dark theme
  useEffect(() => {
    if (!isCapacitorAndroid()) return;
    const isDark = resolvedTheme === 'dark';
    void StatusBar.setStyle({ style: isDark ? Style.Dark : Style.Light }).catch(() => {});
    void StatusBar.setBackgroundColor({ color: isDark ? '#09111e' : '#ffffff' }).catch(() => {});
  }, [resolvedTheme]);

  // SplashScreen hide + Hardware Back Button + Deep Links + App Lifecycle + Push Notifications
  useEffect(() => {
    if (!isNativeApp()) return;

    void SplashScreen.hide({ fadeOutDuration: 250 }).catch(() => {});

    const handles: Array<{ remove: () => Promise<void> }> = [];

    const setup = async () => {
      // 1. Hardware Back Button
      const backHandle = await CapApp.addListener('backButton', ({ canGoBack }) => {
        // Close any open Radix dialog/popover first if present
        const openDialog = document.querySelector('[role="dialog"][data-state="open"]');
        if (openDialog) {
          document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
          return;
        }

        const isRootTab =
          pathname === '/dashboard' || pathname === '/login' || pathname === '/';
        if (!isRootTab && canGoBack) {
          router.back();
          return;
        }

        const now = Date.now();
        if (now - lastBackPressRef.current < 2000) {
          void CapApp.exitApp();
        } else {
          lastBackPressRef.current = now;
          void triggerHaptic('light');
          toast('Press back again to exit TripSync');
        }
      });
      handles.push(backHandle);

      // 2. Deep Links (tripsync:// & https://tripsync-479.netlify.app/*)
      const urlHandle = await CapApp.addListener('appUrlOpen', ({ url }) => {
        const route = extractSafeRoute(url);
        if (route) {
          router.push(route);
        }
      });
      handles.push(urlHandle);

      // 3. App Foreground / Background Lifecycle
      const stateHandle = await CapApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) {
          window.dispatchEvent(new CustomEvent('tripsync:app-resumed'));
        }
      });
      handles.push(stateHandle);

      // 4. Push Notifications (only register FCM when NEXT_PUBLIC_ENABLE_NATIVE_PUSH=true & google-services.json is bundled)
      if (process.env.NEXT_PUBLIC_ENABLE_NATIVE_PUSH === 'true') {
        try {
          const perm = await PushNotifications.checkPermissions();
          if (perm.receive === 'prompt') {
            await PushNotifications.requestPermissions();
          }
          if (perm.receive === 'granted') {
            await PushNotifications.register();
          }
          const actionHandle = await PushNotifications.addListener(
            'pushNotificationActionPerformed',
            (event) => {
              const link = event.notification?.data?.link;
              if (typeof link === 'string' && link.startsWith('/')) {
                router.push(link);
              } else {
                router.push('/notifications');
              }
            }
          );
          handles.push(actionHandle);
        } catch {
          // Ignore push setup errors
        }
      }
    };

    void setup();

    // Hide or reposition Netlify injected floating "Powered by Netlify" badge (supports Shadow DOM)
    const handleNetlifyBadge = () => {
      try {
        const allNodes = document.querySelectorAll('*');
        allNodes.forEach((el) => {
          const tag = el.tagName.toLowerCase();
          const id = (el.id || '').toLowerCase();
          const cls = typeof el.className === 'string' ? el.className.toLowerCase() : '';
          const href = el.getAttribute('href') || '';
          const src = el.getAttribute('src') || '';
          const shadowText = el.shadowRoot?.textContent || '';
          const lightText = el.textContent || '';

          const isNetlifyNode =
            tag.includes('netlify') ||
            id.includes('netlify') ||
            cls.includes('netlify') ||
            href.includes('netlify.com') ||
            src.includes('netlify') ||
            shadowText.includes('Powered by Netlify') ||
            (lightText.trim() === 'Powered by Netlify' &&
              getComputedStyle(el).position === 'fixed');

          if (isNetlifyNode) {
            const htmlEl = el as HTMLElement;
            htmlEl.style.setProperty('display', 'none', 'important');
            htmlEl.style.setProperty('visibility', 'hidden', 'important');
            htmlEl.style.setProperty('pointer-events', 'none', 'important');
            htmlEl.style.setProperty('top', '72px', 'important');
            htmlEl.style.setProperty('bottom', 'auto', 'important');
          }
        });
      } catch {
        // Ignore DOM scan errors
      }
    };
    handleNetlifyBadge();
    const timer = window.setTimeout(handleNetlifyBadge, 1200);
    const observer = new MutationObserver(handleNetlifyBadge);
    observer.observe(document.documentElement, { childList: true, subtree: true });

    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
      for (const h of handles) {
        void h.remove().catch(() => {});
      }
    };
  }, [pathname, router]);

  // Network connectivity detection (both native Android & web)
  useEffect(() => {
    let mounted = true;
    let netHandle: { remove: () => Promise<void> } | null = null;

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setOffline(true);
    }

    const onOnline = () => {
      setOffline(false);
      window.dispatchEvent(new CustomEvent('tripsync:network-reconnected'));
      toast.success('Back online — syncing TripSync');
    };
    const onOffline = () => setOffline(true);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    if (isNativeApp()) {
      void Network.getStatus().then((status) => {
        if (mounted) setOffline(!status.connected);
      });
      void Network.addListener('networkStatusChange', (status) => {
        if (!mounted) return;
        setOffline((prev) => {
          if (prev && status.connected) {
            window.dispatchEvent(new CustomEvent('tripsync:network-reconnected'));
            toast.success('Connection restored');
          }
          return !status.connected;
        });
      }).then((h) => {
        netHandle = h;
      });
    }

    return () => {
      mounted = false;
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      if (netHandle) void netHandle.remove().catch(() => {});
    };
  }, []);

  if (!offline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-0 top-0 z-[100] flex items-center justify-center gap-2 bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 shadow-md pt-safe"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0" />
      <span>You’re offline — unsent drafts are saved locally</span>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="ml-1 inline-flex items-center gap-1 rounded-full bg-slate-950/15 px-2 py-0.5 text-[11px] hover:bg-slate-950/25"
      >
        <RefreshCw className="h-3 w-3" /> Retry
      </button>
    </div>
  );
}
