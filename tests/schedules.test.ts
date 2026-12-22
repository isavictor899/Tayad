import { describe, expect, it } from 'vitest';
import { docTables } from '../src/lib/oldWord';
import { digests, type ClassRow } from '../src/lib/notify';
import { classesOn, parseGrid, understand } from '../src/lib/timetable';

const HEAD = ['DATE', 'DAY', 'TIME', 'TOPIC', 'LECTURER'];
const dates = (t: ReturnType<typeof understand>) => t.classes.map((c) => c.on_date);

describe('lecture schedules with a date per row', () => {
  it('reads topic, lecturer, time and course', () => {
    const t = understand({
      text: 'SURG 400: TERM 1 LECTURE SCHEDULE',
      grids: [[HEAD, ['14/1/26', 'WED', '8-9 AM', 'Venous disorders', 'Dr A'], ['16/1/26', 'FRIDAY', '2-4 PM', 'CAT 1', '']]],
    });
    expect(t).toMatchObject({ kind: 'dated', course: 'SURG 400', notes: [] });
    expect(t.classes).toEqual([
      { day: 3, starts: '08:00', ends: '09:00', title: 'Venous disorders', venue: null, lecturer: 'Dr A', on_date: '2026-01-14', course: 'SURG 400' },
      { day: 5, starts: '14:00', ends: '16:00', title: 'CAT 1', venue: null, lecturer: null, on_date: '2026-01-16', course: 'SURG 400' },
    ]);
  });

  it("moves last year's dates to the year their weekday fits", () => {
    const t = understand({
      text: 'SURG 420 LECTURE SCHEDULE\nTuesdays 4-6pm',
      grids: [[['DATE', 'TIME', 'TOPIC'], ['7/4/25', '4-6 pm', 'Airway'], ['14/4/25', '4-6 pm', 'CAT I']]],
    });
    expect(dates(t)).toEqual(['2026-04-07', '2026-04-14']);
    expect(t.notes[0]).toContain('2026 is used');
  });

  it('corrects one wrong month, and only flags what it cannot settle', () => {
    const row = (d: string, day: string) => ['1', `${day}\n${d}`, '4 – 6 p.m', `Topic ${d}`, 'Dr. T'];
    const H = ['WEEK', 'DATE', 'TIME', 'TOPIC', 'LECTURER'];
    const t = understand({ text: 'REPH 400', grids: [[H, row('13/1/2026', 'Tuesday'), row('20/2/2026', 'Tuesday'), row('27/1/2026', 'Tuesday')]] });
    expect(dates(t)).toEqual(['2026-01-13', '2026-01-20', '2026-01-27']);
    const u = understand({ text: '', grids: [[H, row('13/1/2026', 'Tuesday'), row('21/1/2026', 'Tuesday'), row('27/1/2026', 'Tuesday')]] });
    expect(dates(u)[1]).toBe('2026-01-21');
    expect(u.notes[0]).toContain('Please check it');
  });

  it('reads tables from an old Word file, blank cells included', () => {
    const raw = 'REPH 400 SCHEDULE\rWEEK\x07DATE\x07TIME\x07\x071\x07Monday\r12/1/2026\x077-9 a.m\x07\x07\x0713/1/2026\x074-6 p.m\x07\x07Prepared by\r';
    const { grids, text } = docTables(raw);
    expect(grids).toEqual([[['WEEK', 'DATE', 'TIME'], ['1', 'Monday\n12/1/2026', '7-9 a.m'], ['', '13/1/2026', '4-6 p.m']]]);
    expect(text).toContain('REPH 400 SCHEDULE');
    expect(text).toContain('Prepared by');
  });
});

describe('a master timetable for several classes', () => {
  it('splits a shared cell by class and reads its odd times', () => {
    const c = parseGrid([
      ['DAY', '7.30.00-9AM', '9-00AM - 1PM', '1-\n2PM', '4-6PM'],
      ['Monday', '', 'BSc. YR 4 REPH 400\nGynaecology\n(Bedside/MINOR\nTHEATRE/)\nDr. N', 'LUN\nCH', ''],
      ['Tuesday', 'Ward Work', '', 'LUN\nCH', 'BSc YEAR 4\nREPH 401\nLECTUREDr. S/T\nBSC. YR 3 REPH 300\nLecture\nDr.O'],
    ]);
    expect(c.map((x) => [x.day, x.starts, x.ends, x.title, x.lecturer, x.venue, x.cohort])).toEqual([
      [1, '09:00', '13:00', 'REPH 400 Gynaecology (Bedside/MINOR THEATRE/)', 'Dr. N', null, 'BSc Year 4'],
      [2, '07:30', '09:00', 'Ward Work', null, null, undefined],
      [2, '16:00', '18:00', 'REPH 401 LECTURE', 'Dr. S/T', null, 'BSc Year 4'],
      [2, '16:00', '18:00', 'REPH 300 Lecture', 'Dr.O', null, 'BSc Year 3'],
    ]);
  });
});

describe('weekly classes and dated lectures together', () => {
  const row = (r: Partial<ClassRow>): ClassRow => ({ id: r.title!, day: 2, starts: '16:00', ends: '18:00', title: '', venue: null, lecturer: null, ...r });
  const list = [
    row({ title: 'Anesthesia (SURG 420)' }),
    row({ title: 'Clinical rotations', starts: '09:00', ends: '13:00' }),
    row({ title: 'Airway', on_date: '2026-04-07', course: 'SURG 420' }),
  ];
  it('shows the topic in place of its weekly slot, on its date only', () => {
    expect(classesOn(list, new Date(2026, 3, 7)).map((c) => c.title)).toEqual(['Clinical rotations', 'Airway']);
    expect(classesOn(list, new Date(2026, 3, 14)).map((c) => c.title)).toEqual(['Clinical rotations', 'Anesthesia (SURG 420)']);
  });
  it('rings per evening while lectures are coming, and weekly otherwise', () => {
    const now = new Date(2026, 3, 1, 12);
    const d = digests(list, '20:00', now, '2026-04-01');
    expect(d.map((x) => x.on?.getDate())).toEqual([6, 13, 20, 27]);
    expect(d[0].body).toContain('Airway');
    const w = digests(list, '20:00', now, '2026-05-01');
    expect(w).toHaveLength(1);
    expect(w[0].on).toBeNull();
    expect(w[0].body).not.toContain('Airway');
  });
});
