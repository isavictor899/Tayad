import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import type { LibFile, Progress } from '../src/lib/library';
import type { ClassRow } from '../src/lib/notify';
import { widgetClasses, widgetReading, widgetRoute } from '../src/lib/widget';

const cls = (c: Partial<ClassRow>): ClassRow => ({ id: 'x', day: 1, starts: '08:00', ends: '10:00', title: 'Surgery', venue: null, lecturer: null, ...c });

describe('widget classes', () => {
  const from = new Date(2026, 0, 5, 15); // a Monday
  it('puts weekly classes on real dates, and a dated lecture in place of its slot', () => {
    const w = widgetClasses([cls({ venue: 'LT 1' }), cls({ on_date: '2026-01-12', title: 'Cataract', course: 'SURG 430', lecturer: 'Dr. Test' })], from);
    expect(w.list).toHaveLength(8);
    expect(w.list[0]).toEqual({ day: '2026-01-05', starts: '08:00', ends: '10:00', title: 'Surgery', sub: 'LT 1' });
    expect(w.list[1]).toMatchObject({ day: '2026-01-12', title: 'Cataract', sub: 'SURG 430, Dr. Test' });
    expect(w.until).toBe('2026-03-01');
  });
  it('knows an empty timetable from one with nothing coming up', () => {
    expect(widgetClasses([], from)).toMatchObject({ any: false, list: [] });
    expect(widgetClasses([cls({ on_date: '2025-06-02' })], from)).toMatchObject({ any: true, list: [] });
  });
});

describe('widget reading', () => {
  const file = (id: string, unit: string) => ({ id, unit, title: id, ext: 'pdf', section: 'notes' }) as LibFile;
  const prog = (file_id: string, at: string, status: Progress['status'] = 'reading'): Progress => ({ file_id, position: 12, total: 48, status, seconds: 60, last_opened_at: at });
  const lib = (files: LibFile[], progress: Progress[]) => ({ files, byId: new Map(files.map((f) => [f.id, f])), progress: new Map(progress.map((p) => [p.file_id, p])), readNext: [], here: () => true });

  it('shows the file opened last and when each rotation you have notes for was read', () => {
    const w = widgetReading(lib([file('stroke', 'imed.neuro'), file('pph', 'rh.obs'), file('hernia', 'surg.general')], [prog('stroke', '2026-01-05T12:00:00Z'), prog('pph', '2026-01-02T12:00:00Z', 'done')]));
    expect(w.file).toEqual({ id: 'stroke', title: 'stroke', where: 'Page 12 of 48', percent: 25, rot: 'imed' });
    expect(w.rotations).toEqual([
      { id: 'imed', name: 'IMed', last: '2026-01-05' },
      { id: 'surg', name: 'Surg', last: '' },
      { id: 'rh', name: 'RH', last: '2026-01-02' },
    ]);
  });
  it('has no nudges before you start reading', () => {
    expect(widgetReading(lib([file('pph', 'rh.obs')], []))).toEqual({ file: null, rotations: [] });
  });
});

describe('widget taps', () => {
  it('open only the screens the widget uses', () => {
    expect(widgetRoute('ke.tayad.app://open/read/3f2a-11')).toBe('/read/3f2a-11');
    expect(widgetRoute('ke.tayad.app://open/unit/rh')).toBe('/unit/rh');
    expect(widgetRoute('ke.tayad.app://open/schedule')).toBe('/schedule');
    expect(widgetRoute('ke.tayad.app://open/')).toBe('/');
    expect(widgetRoute('ke.tayad.app://open//evil.example')).toBeNull();
    expect(widgetRoute('ke.tayad.app://auth-callback?code=1')).toBeNull();
    expect(widgetRoute(undefined)).toBeNull();
  });
});

const hasJava = (() => {
  try {
    execFileSync('javac', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

describe.runIf(hasJava)('what the phone picks', () => {
  let out = '';
  beforeAll(() => {
    out = mkdtempSync(join(tmpdir(), 'tayad-widget-'));
    execFileSync('javac', ['-encoding', 'UTF-8', '-d', out, 'android/app/src/main/java/ke/tayad/app/WidgetPick.java', 'tests/java/WidgetCli.java'], { stdio: 'ignore' });
  }, 60_000);
  const pick = (now: string, last: string, ...classes: string[]) =>
    execFileSync('java', ['-cp', out, 'ke.tayad.app.WidgetCli', now, last, ...classes], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().split('\t');
  const week = ['2026-01-05|08:00|10:00|Surgery', '2026-01-05|16:00||Eyes', '2026-01-06|08:00|10:00|Paeds'];

  it('moves from the class that is on, to the next, to tomorrow', () => {
    expect(pick('2026-01-05T07:00', '', ...week).slice(0, 3)).toEqual(['Surgery', 'false', '2026-01-05T08:00']);
    expect(pick('2026-01-05T08:00', '', ...week).slice(0, 3)).toEqual(['Surgery', 'true', '2026-01-05T10:00']);
    expect(pick('2026-01-05T10:00', '', ...week).slice(0, 3)).toEqual(['Eyes', 'false', '2026-01-05T16:00']);
    // No end time: an hour.
    expect(pick('2026-01-05T16:30', '', ...week).slice(0, 3)).toEqual(['Eyes', 'true', '2026-01-05T17:00']);
    expect(pick('2026-01-05T17:00', '', ...week).slice(0, 3)).toEqual(['Paeds', 'false', '2026-01-06T00:00']);
    expect(pick('2026-01-07T09:00', '', ...week).slice(0, 3)).toEqual(['none', 'false', '2026-01-08T00:00']);
  });

  it('nudges about the rotation left longest, then one never opened', () => {
    const nudge = (last: string) => pick('2026-01-20T18:00', last)[3];
    expect(nudge('2026-01-19,2026-01-08,2026-01-12')).toBe('1');
    expect(nudge(',2026-01-12')).toBe('1');
    expect(nudge('2026-01-19,')).toBe('1');
    expect(nudge('2026-01-14,2026-01-19')).toBe('-1');
    // A week is a week from the morning on.
    expect(pick('2026-01-20T06:00', '2026-01-13')[3]).toBe('0');
  });

  it('lists rotations never opened first, then the longest left', () => {
    expect(pick('2026-01-20T18:00', '2026-01-19,2026-01-08,,2026-01-12')[4]).toBe('[2, 1, 3, 0]');
  });
}, 60_000);
