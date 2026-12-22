// @vitest-environment jsdom
// The Year 4 teaching timetable layout, as Word and as PDF: a course list, then a week with days down
// the side, LUNCH spelled down its column, and day labels centred in tall rows.
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { classesFrom, gridFromWords, gridsFromDocx, gridsFromPdf, parseGrid } from '../src/lib/timetable';

vi.mock('../src/lib/pdf', () => ({ pdfjs: () => import('pdfjs-dist/legacy/build/pdf.mjs') }));

const CR = 'Clinical rotations';
const WEEK = [
  [1, '08:00', '09:00', 'Dermotoveneriology (MEDS 420)'],
  [1, '09:00', '13:00', CR],
  [1, '14:00', '16:00', CR],
  [1, '16:00', '18:00', 'Ophthalmology (SURG 430)'],
  [2, '08:00', '09:00', 'Dermotoveneriology (MEDS 420)'],
  [2, '09:00', '13:00', CR],
  [2, '14:00', '16:00', CR],
  [2, '16:00', '18:00', 'Anesthesia (SURG 420)'],
  [3, '08:00', '09:00', 'Health Economics and Entrepreneurship (COMH 421)'],
  [3, '09:00', '13:00', CR],
  [3, '14:00', '16:00', CR],
  [3, '16:00', '18:00', 'Dental Health (SURG 450)'],
  [4, '08:00', '09:00', 'Imaging Sciences (SURG 460)'],
  [4, '09:00', '13:00', CR],
  [4, '14:00', '16:00', 'Grand round'],
  [4, '16:00', '18:00', 'Ear, Nose and Throat (SURG 440)'],
  [5, '08:00', '09:00', 'Palliative Medicine (MEDS 401)'],
  [5, '09:00', '13:00', CR],
  [5, '14:00', '16:00', 'Health Economics and Entrepreneurship (COMH 421)'],
  [5, '16:00', '18:00', 'Imaging Sciences (SURG 460)'],
];
const load = (f: string) => {
  const b = readFileSync(`tests/fixtures/${f}`);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
const short = ({ grids }: { grids: string[][][] }) => classesFrom(grids).map((c) => [c.day, c.starts, c.ends, c.title]);

describe('the Year 4 timetable layout', () => {
  it('reads the Word file', async () => {
    // mammoth's Node build takes a Buffer where the browser build takes an ArrayBuffer.
    const mammoth = (await import('mammoth')).default;
    const real = mammoth.convertToHtml.bind(mammoth);
    vi.spyOn(mammoth, 'convertToHtml').mockImplementation((i) => real({ buffer: Buffer.from((i as { arrayBuffer: ArrayBuffer }).arrayBuffer) }));
    expect(short(await gridsFromDocx(load('timetable.docx')))).toEqual(WEEK);
  });

  it('reads the PDF', async () => {
    expect(short(await gridsFromPdf(load('timetable.pdf')))).toEqual(WEEK);
    // …and without the lines around its cells.
    expect(short(await gridsFromPdf(load('timetable.pdf'), false))).toEqual(WEEK);
  });

  it('skips LUNCH merged down one tall cell', () => {
    const lunch = 'L\nU\nN\nC\nH';
    const g = [['DAY/TIME', '8.00-9.00 AM', '1.00-2.00 PM'], ['MONDAY', 'Surgery', lunch], ['TUESDAY', 'ENT', lunch]];
    expect(parseGrid(g).map((c) => c.title)).toEqual(['Surgery', 'ENT']);
  });

  it('fills a bare course code from the course list, lecturer included', () => {
    const c = classesFrom([
      [['SNO', 'COURSE CODE', 'COURSE TITLE', 'CF', 'LECTURER'], ['1.', 'SURG 420', 'Anesthesia', '3.0', 'Dr. Otieno']],
      [['DAY', '8-9 AM', '9-10 AM'], ['MON', 'SURG 420', ''], ['TUE', '', 'SURG 420']],
    ]);
    expect(c[0]).toMatchObject({ title: 'Anesthesia (SURG 420)', lecturer: 'Dr. Otieno' });
  });

  it('keeps day labels that sit at the top of their row with the lines below them', () => {
    const w = (s: string, x: number, y: number) => ({ s, x, y, w: s.length * 5, h: 10 });
    const g = gridFromWords([
      w('8-9 AM', 100, 200), w('9-10 AM', 200, 200),
      w('MON', 10, 180), w('Surgery', 100, 180), w('LT 2', 100, 168),
      w('TUE', 10, 140), w('ENT', 200, 140), w('LT 3', 200, 128),
    ])!;
    expect(parseGrid(g)).toMatchObject([{ day: 1, title: 'Surgery', venue: 'LT 2' }, { day: 2, title: 'ENT', venue: 'LT 3' }]);
  });
});
