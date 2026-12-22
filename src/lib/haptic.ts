import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { isApp } from './native';

/** Small vibrations on the phone; nothing in a browser. */
export const haptic = {
  tap: () => void (isApp && Haptics.selectionChanged().catch(() => {})),
  press: () => void (isApp && Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {})),
  done: () => void (isApp && Haptics.notification({ type: NotificationType.Success }).catch(() => {})),
};
