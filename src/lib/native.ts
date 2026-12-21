import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';

/** True inside the Android app, false in a browser. */
export const isApp = Capacitor.isNativePlatform();

/** Status bar icons: light on the dark theme, dark on the light theme. */
export function styleSystemBars(theme: 'dark' | 'light') {
  if (!isApp) return;
  SystemBars.setStyle({ style: theme === 'dark' ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch(() => {});
}
