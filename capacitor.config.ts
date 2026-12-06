import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.saiful69x.app',
  appName: 'SAIFUL 69X',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    allowNavigation: [
      '*.run.app',
      '*.firebaseapp.com',
      '*.googleapis.com',
      'accounts.google.com',
      'github.com',
      't.me',
    ],
  },
  android: {
    allowMixedContent: false,
    backgroundColor: '#080B13',
  },
};

export default config;
