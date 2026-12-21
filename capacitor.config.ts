import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'ke.tayad.app',
  appName: 'Tayad',
  webDir: 'dist',
  backgroundColor: '#000000',
  android: {
    // The app reads notes on the phone itself; keep the WebView fast and quiet.
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    SystemBars: { insetsHandling: 'native', initialViewportFitValueHint: 'cover' },
  },
};

export default config;
