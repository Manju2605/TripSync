import type { CapacitorConfig } from '@capacitor/cli';

const serverUrl = process.env.CAPACITOR_SERVER_URL || 'https://tripsync-479.netlify.app';
const isDevServer = serverUrl.startsWith('http://');

const config: CapacitorConfig = {
  appId: 'app.tripsync.mobile',
  appName: 'TripSync',
  webDir: 'capacitor-www',
  server: {
    url: serverUrl,
    cleartext: isDevServer,
    errorPath: 'offline.html',
    allowNavigation: [
      'tripsync-479.netlify.app',
      '*.supabase.co',
      'accounts.google.com',
      'maps.google.com',
      '*.google.com',
      '*.youtube.com',
    ],
  },
  android: {
    backgroundColor: '#09111e',
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: process.env.CAPACITOR_DEBUG === 'true',
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1500,
      launchAutoHide: true,
      backgroundColor: '#09111e',
      androidSplashResourceName: 'splash',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
      splashFullScreen: true,
      splashImmersive: true,
    },
    StatusBar: {
      overlaysWebView: false,
      style: 'DARK',
      backgroundColor: '#09111e',
    },
    Keyboard: {
      resize: 'body',
      resizeOnFullScreen: true,
    },
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
  },
};

export default config;
