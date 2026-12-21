import { describe, expect, it } from 'vitest';
import { dayOf, parseGrid, splitCell, timeRange } from '../src/lib/timetable';
import { balance } from '../src/lib/insights';
import { digestText } from '../src/lib/notify';

describe('timetable', () => {
  it('reads times in the ways timetables write them', () => {
    expect(timeRange('8:00-10:00')).toEqual(['08:00', '10:00']);
    expect(timeRange('0800 - 1000hrs')).toEqual(['08:00', '10:00']);
    expect(timeRange('8.00am – 10.00am')).toEqual(['08:00', '10:00']);
    expect(timeRange('2-4pm')).toEqual(['14:00', '16:00']);
    expect(timeRange('2.00 - 4.00')).toEqual(['14:00', '16:00']);
    expect(timeRange('11:00 to 1:00')).toEqual(['11:00', '13:00']);
    expect(dayOf('MONDAY')).toBe(1);
    expect(dayOf('Thur')).toBe(4);
    expect(dayOf('Mondays are long')).toBeNull();
  });

  it('splits class, venue and lecturer', () => {
    expect(splitCell('Surgery – Breast\nLT 2\nDr. Kamau')).toEqual({ title: 'Surgery – Breast', venue: 'LT 2', lecturer: 'Dr. Kamau' });
    expect(splitCell('Paediatrics (Hall B)')).toEqual({ title: 'Paediatrics', venue: 'Hall B', lecturer: null });
  });

  it('days down the side, times across the top', () => {
    const grid = [
      ['DAY', '8:00-10:00', '10:00-10:30', '10:30-12:30', '2:00-4:00'],
      ['MONDAY', 'Internal Medicine\nLT1', 'BREAK', 'Surgery\nLT1\nDr. Otieno', 'COMH 421'],
      ['TUESDAY', 'Paediatrics', 'BREAK', 'Paediatrics', ''],
      ['WEDNESDAY', 'RH\nWard 5', 'BREAK', '', 'Free'],
    ];
    const c = parseGrid(grid);
    expect(c).toHaveLength(6);
    expect(c[0]).toEqual({ day: 1, starts: '08:00', ends: '10:00', title: 'Internal Medicine', venue: 'LT1', lecturer: null });
    expect(c.find((x) => x.title === 'Surgery')).toMatchObject({ day: 1, starts: '10:30', venue: 'LT1', lecturer: 'Dr. Otieno' });
    expect(c.find((x) => x.title === 'COMH 421')).toMatchObject({ starts: '14:00', ends: '16:00' });
    expect(c.filter((x) => x.day === 3)).toHaveLength(1);
  });

  it('days across the top, times down the side, joining a class over two slots', () => {
    const grid = [
      ['Time', 'Mon', 'Tue', 'Wed'],
      ['8-9am', 'Surgery', 'Pharmacology', ''],
      ['9-10am', 'Surgery', '', 'ENT'],
      ['11-12', 'Lunch', 'Ophthalmology', ''],
    ];
    const c = parseGrid(grid);
    expect(c.find((x) => x.title === 'Surgery')).toEqual({ day: 1, starts: '08:00', ends: '10:00', title: 'Surgery', venue: null, lecturer: null });
    expect(c.map((x) => x.title).sort()).toEqual(['ENT', 'Ophthalmology', 'Pharmacology', 'Surgery']);
  });

  it('a simple list', () => {
    const c = parseGrid([
      ['Monday', '8:00 - 10:00', 'Dermatology', 'Skills lab'],
      ['', '11:00 - 13:00', 'Anaesthesia', 'LT3'],
      ['Thursday', '14:00-16:00', 'Psychiatry', ''],
    ]);
    expect(c).toHaveLength(3);
    expect(c[1]).toMatchObject({ day: 1, starts: '11:00', title: 'Anaesthesia', venue: 'LT3' });
    expect(c[2]).toMatchObject({ day: 4, title: 'Psychiatry' });
  });

  it('writes the evening note', () => {
    const t = digestText(
      [
        { id: '1', day: 2, starts: '10:30', ends: '12:30', title: 'Surgery', venue: 'LT1', lecturer: null },
        { id: '2', day: 2, starts: '08:00', ends: null, title: 'IMed', venue: null, lecturer: null },
        { id: '3', day: 3, starts: '08:00', ends: null, title: 'RH', venue: null, lecturer: null },
      ],
      2,
    );
    expect(t).toBe('08:00 IMed\n10:30–12:30 Surgery · LT1');
  });
});

describe('reading balance', () => {
  const today = new Date('2027-03-15T10:00:00');
  const day = (n: number) => new Date(today.getTime() - n * 86400e3).toISOString().slice(0, 10);
  it('flags too much of one rotation and one left behind', () => {
    const log = [
      ...[1, 2, 3, 4, 5].map((d) => ({ day: day(d), unit: 'surg.ortho', seconds: 2 * 3600 })),
      { day: day(2), unit: 'imed.cardio', seconds: 3600 },
      { day: day(3), unit: 'paeds.neonat', seconds: 1800 },
      { day: day(20), unit: 'rh.obs', seconds: 3600 },
    ];
    const b = balance(log, today);
    const kinds = b.notes.map((n) => `${n.kind}:${n.rotation}`);
    expect(kinds).toContain('too_much:surg');
    expect(kinds).toContain('neglected:rh');
    expect(b.perRotation.find((r) => r.id === 'surg')!.seconds).toBe(10 * 3600);
  });
  it('says nothing when nothing has been read', () => {
    expect(balance([], today).notes).toEqual([]);
  });
});
