import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.moii.couple',
  appName: 'Moii',
  webDir: 'cap-www',
  server: {
    url: 'https://moi-web-app.vercel.app',
    cleartext: false,
    allowNavigation: ['moi-web-app.vercel.app']
  },
  android: {
    allowMixedContent: false,
    webContentsDebuggingEnabled: false
  }
};
export default config;
