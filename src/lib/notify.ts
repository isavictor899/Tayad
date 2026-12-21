// Reading times that ring, and a note the night before listing tomorrow's classes.
// On the phone these are real Android notifications; on a laptop they only show while Tayad is open.
import { LocalNotifications } from '@capacitor/local-notifications';
import { isApp } from './native';
import { DAY_NAMES } from './timetable';
import { unitLabel } from './units';

export interface Reminder {
  id: string;
  label: string;
  days: number[];
  at_time: string;
  unit: string | null;
  enabled: boolean;
}
export interface ClassRow {
  id: string;
  day: number;
  starts: string;
  ends: string | null;
  title: string;
  venue: string | null;
  lecturer: string | null;
}

const READING_BASE = 100000;
const CLASSES_BASE = 900000;

/** Stable small number from a uuid, for notification ids. */
const idNum = (uuid: string) => parseInt(uuid.replace(/-/g, '').slice(0, 6), 16) % 9000;

export function digestText(classes: ClassRow[], day: number): string {
  return classes
    .filter((c) => c.day === day)
    .sort((a, b) => a.starts.localeCompare(b.starts))
    .map((c) => `${c.starts}${c.ends ? '–' + c.ends : ''} ${c.title}${c.venue ? ' · ' + c.venue : ''}`)
    .join('\n');
}

export async function notificationsAllowed(): Promise<boolean> {
  if (isApp) return (await LocalNotifications.checkPermissions()).display === 'granted';
  return typeof Notification !== 'undefined' && Notification.permission === 'granted';
}

export async function askForNotifications(): Promise<boolean> {
  if (isApp) {
    const p = await LocalNotifications.requestPermissions();
    try {
      const exact = await LocalNotifications.checkExactNotificationSetting();
      if (exact.exact_alarm !== 'granted') await LocalNotifications.changeExactNotificationSetting();
    } catch {
      /* older Android: always exact */
    }
    return p.display === 'granted';
  }
  if (typeof Notification === 'undefined') return false;
  return (await Notification.requestPermission()) === 'granted';
}

let channelsMade = false;
async function channels() {
  if (channelsMade) return;
  await LocalNotifications.createChannel({ id: 'reading', name: 'Reading times', description: 'Your scheduled reading', importance: 5, vibration: true, visibility: 1 });
  await LocalNotifications.createChannel({ id: 'classes', name: 'Tomorrow’s classes', description: 'The evening before class days', importance: 4, vibration: true, visibility: 1 });
  channelsMade = true;
}

/** Replaces every scheduled Tayad notification with the current reminders and timetable. */
export async function syncNotifications(reminders: Reminder[], classes: ClassRow[], digestTime: string, classesOn: boolean) {
  if (!isApp) return startWebTimer(reminders, classes, digestTime, classesOn);
  await channels();
  const pending = await LocalNotifications.getPending();
  if (pending.notifications.length) await LocalNotifications.cancel({ notifications: pending.notifications.map((n) => ({ id: n.id })) });

  const list: Parameters<typeof LocalNotifications.schedule>[0]['notifications'] = [];
  for (const r of reminders.filter((x) => x.enabled)) {
    const [hour, minute] = r.at_time.split(':').map(Number);
    for (const d of r.days) {
      list.push({
        id: READING_BASE + idNum(r.id) * 10 + d,
        title: r.label || 'Reading time',
        body: r.unit ? `Today: ${unitLabel(r.unit)}. Open Tayad to continue where you left off.` : 'Open Tayad to continue where you left off.',
        channelId: 'reading',
        schedule: { on: { weekday: d + 1, hour, minute }, allowWhileIdle: true },
        extra: { route: '/' },
      });
    }
  }
  if (classesOn) {
    const [hour, minute] = digestTime.split(':').map(Number);
    for (let day = 0; day < 7; day++) {
      const body = digestText(classes, day);
      if (!body) continue;
      const eve = (day + 6) % 7;
      list.push({
        id: CLASSES_BASE + day,
        title: `Tomorrow (${DAY_NAMES[day]}): ${classes.filter((c) => c.day === day).length} class${classes.filter((c) => c.day === day).length === 1 ? '' : 'es'}`,
        body,
        largeBody: body,
        channelId: 'classes',
        schedule: { on: { weekday: eve + 1, hour, minute }, allowWhileIdle: true },
        extra: { route: '/schedule' },
      });
    }
  }
  if (list.length) await LocalNotifications.schedule({ notifications: list });
}

/** Laptop: checks each minute while Tayad is open. */
let timer: number | undefined;
function startWebTimer(reminders: Reminder[], classes: ClassRow[], digestTime: string, classesOn: boolean) {
  window.clearInterval(timer);
  const fired = new Set<string>();
  timer = window.setInterval(() => {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const now = new Date();
    const hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const key = (s: string) => `${now.toDateString()}|${s}`;
    for (const r of reminders) {
      if (r.enabled && r.days.includes(now.getDay()) && r.at_time === hm && !fired.has(key(r.id))) {
        fired.add(key(r.id));
        new Notification(r.label || 'Reading time', { body: r.unit ? `Today: ${unitLabel(r.unit)}` : 'Continue where you left off', icon: '/icon-192.png' });
      }
    }
    if (classesOn && digestTime === hm && !fired.has(key('digest'))) {
      fired.add(key('digest'));
      const tomorrow = (now.getDay() + 1) % 7;
      const body = digestText(classes, tomorrow);
      if (body) new Notification(`Tomorrow's classes`, { body, icon: '/icon-192.png' });
    }
  }, 20_000);
}
