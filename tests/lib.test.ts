import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import mammoth from 'mammoth';
import JSZip from 'jszip';
import { extractPdf, type PdfjsLike } from '../src/lib/extract/pdf';
import { extractDocx } from '../src/lib/extract/docx';
import { extractPptx } from '../src/lib/extract/pptx';
import { extractText } from '../src/lib/extract/text';
import { detectType, sha256, unsupportedReason } from '../src/lib/extract/index';
import { splitLong } from '../src/lib/extract/sections';
import { guessKind, guessRotation, guessTopic } from '../src/lib/classify';
import { previewIntervals, schedule } from '../src/lib/srs';
import { buildPlan, weekFor } from '../src/lib/plan';
import { htmlToText, linesToHtml } from '../src/lib/html';
import syllabus from '../src/data/syllabus.json';
import type { Topic } from '../src/lib/types';

const fixture = (n: string) => new Uint8Array(readFileSync(`tests/fixtures/${n}`));
const topics = syllabus as Topic[];

describe('readers', () => {
  it('PDF book: one section per bookmarked chapter, with page ranges', async () => {
    const ex = await extractPdf(fixture('book.pdf'), pdfjs as unknown as PdfjsLike, 'Medicine book');
    expect(ex.needsOcr).toBe(false);
    expect(ex.pages).toBe(4);
    expect(ex.sections.map((s) => [s.heading, s.pageFrom, s.pageTo])).toEqual([
      ['Chapter 1: Heart failure', 1, 2],
      ['Chapter 2: Hypertension', 3, 4],
    ]);
    expect(ex.sections[0].text).toContain('ACE inhibitors');
    expect(ex.sections[0].html).toContain('<p>');
  });

  it('PDF with no text layer is flagged for OCR', async () => {
    const ex = await extractPdf(fixture('scan.pdf'), pdfjs as unknown as PdfjsLike, 'Scan');
    expect(ex.needsOcr).toBe(true);
    expect(ex.sections).toEqual([]);
  });

  it('Word document: split at headings, tables kept', async () => {
    const ex = await extractDocx({ buffer: fixture('stroke.docx') }, mammoth as never, 'stroke');
    expect(ex.title).toBe('Stroke clerkship');
    const headings = ex.sections.map((s) => s.heading);
    expect(headings).toEqual(['History of presenting illness', 'Examination', 'Differential diagnosis']);
    expect(ex.sections[1].html).toContain('<table>');
    expect(ex.sections[1].text).toContain('180/100');
    expect(ex.sections[0].text).toContain('right-sided weakness');
  });

  it('PowerPoint: slide titles, bullets and speaker notes', async () => {
    const ex = await extractPptx(fixture('pph.pptx'), JSZip, 'pph');
    expect(ex.title).toBe('Postpartum haemorrhage');
    expect(ex.pages).toBe(3);
    const s = ex.sections[0];
    expect(s.text).toContain('Tone, Trauma, Tissue, Thrombin');
    expect(s.text).toContain('Remember the 4 Ts');
    expect(s.html).toContain('<h3>Management</h3>');
    expect(s.text).not.toMatch(/^\d+$/m); // no stray slide numbers from notes
  });

  it('Markdown notes split at # headings', () => {
    const ex = extractText('# Malaria\nFever and chills.\n## Treatment\nArtemether-lumefantrine.', 'notes');
    expect(ex.sections.map((s) => s.heading)).toEqual(['Malaria', 'Treatment']);
    expect(ex.sections[1].html).toContain('Artemether');
  });

  it('long sections are split at paragraph boundaries', () => {
    const html = Array.from({ length: 30 }, (_, i) => `<p>${'word '.repeat(100)}${i}</p>`).join('');
    const parts = splitLong({ heading: 'Big', html, text: htmlToText(html) }, 2000);
    expect(parts.length).toBeGreaterThan(5);
    expect(parts[1].heading).toBe('Big (part 2)');
    expect(parts.every((p) => p.text.length <= 2600)).toBe(true);
  });

  it('file types and hashing', async () => {
    expect(detectType('Notes.PDF')).toBe('pdf');
    expect(detectType('paper1.jpeg')).toBe('image');
    expect(unsupportedReason('old.doc')).toMatch(/docx/);
    const a = await sha256(new TextEncoder().encode('x').buffer as ArrayBuffer);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
  });

  it('html helpers', () => {
    expect(htmlToText('<p>A &amp; B</p><p>C</p>')).toBe('A & B\nC');
    expect(linesToHtml(['One line', 'continues here.', 'Next para'])).toBe('<p>One line continues here.</p>\n<p>Next para</p>');
  });
});

describe('auto-filing', () => {
  it('rotation from folder names', () => {
    expect(guessRotation('Final year/Paeds/neonatal jaundice.pdf')).toBe('paeds');
    expect(guessRotation('RH notes/PPH.pptx')).toBe('rh');
    expect(guessRotation('OBS & GYN/fibroids.docx')).toBe('rh');
    expect(guessRotation('Surgery OSCE/hernia.docx')).toBe('surg');
    expect(guessRotation('IMed/cardio/heart failure.pdf')).toBe('imed');
    expect(guessRotation('random/file.pdf')).toBeNull();
  });

  it('document kind', () => {
    expect(guessKind('2023 past paper.pdf', 'Paeds')).toBe('past_paper');
    expect(guessKind('stroke clerkship.docx', '')).toBe('clerkship');
    expect(guessKind('Davidson.pdf', '', 1400)).toBe('book');
    expect(guessKind('lecture 3.pptx', '')).toBe('notes');
  });

  it('topic from heading and content, including abbreviations', () => {
    expect(guessTopic(topics, 'rh', 'PPH', 'Postpartum haemorrhage is blood loss... uterine atony. PPH management')).toBe(
      'rh-obstetric-emergencies-postpartum-haemorrhage',
    );
    expect(guessTopic(topics, 'imed', 'Chapter 1: Heart failure', 'Heart failure is a clinical syndrome')).toBe(
      'imed-cardiovascular-heart-failure',
    );
    expect(guessTopic(topics, 'paeds', 'Neonatal jaundice', 'Physiological jaundice appears after 24 hours in the neonate')).toBe(
      'paeds-neonatology-neonatal-jaundice',
    );
    expect(guessTopic(topics, null, 'Introduction', 'Welcome to the course.')).toBeNull();
  });
});

describe('spaced repetition', () => {
  const fresh = { interval_days: 0, ease: 2.5, reps: 0, lapses: 0 };
  const now = new Date('2027-01-01T08:00:00Z');

  it('new card: Good → 1 day, then 3 days, then grows with ease', () => {
    const a = schedule(fresh, 2, now);
    expect(a.interval_days).toBe(1);
    const b = schedule(a, 2, now);
    expect(b.interval_days).toBe(3);
    const c = schedule(b, 2, now);
    expect(c.interval_days).toBe(7.5);
  });

  it('Again resets and comes back in 10 minutes', () => {
    const r = schedule({ interval_days: 20, ease: 2.5, reps: 4, lapses: 0 }, 0, now);
    expect(r).toMatchObject({ interval_days: 0, reps: 0, lapses: 1, ease: 2.3 });
    expect(new Date(r.due_at).getTime() - now.getTime()).toBe(10 * 60_000);
  });

  it('Easy grows faster and raises ease; intervals are capped at a year', () => {
    const r = schedule({ interval_days: 300, ease: 2.5, reps: 6, lapses: 0 }, 3, now);
    expect(r.interval_days).toBe(365);
    expect(r.ease).toBe(2.65);
    expect(previewIntervals(fresh, now)).toEqual({ 0: '10m', 1: '1d', 2: '1d', 3: '4d' });
  });
});

describe('12-month plan', () => {
  const today = new Date(2026, 11, 21);
  const exam = new Date(2027, 11, 21);
  const plan = buildPlan(topics, exam, today, ['imed', 'paeds', 'rh', 'surg']);

  it('covers every topic once in learning and once in revision', () => {
    const learn = plan.weeks.filter((w) => w.phase === 'learn').flatMap((w) => w.topicIds);
    const revise = plan.weeks.filter((w) => w.phase === 'revise').flatMap((w) => w.topicIds);
    expect(new Set(learn).size).toBe(topics.length);
    expect(learn.length).toBe(topics.length);
    expect(revise.length).toBe(topics.length);
  });

  it('follows the rotation order and ends with a mock phase before the exam', () => {
    const first = plan.weeks[0].topicIds[0];
    expect(first.startsWith('imed-')).toBe(true);
    const mocks = plan.weeks.filter((w) => w.phase === 'mock');
    expect(mocks.length).toBeGreaterThanOrEqual(4);
    expect(mocks.at(-1)!.end.getTime()).toBeLessThan(exam.getTime());
    // Weeks are contiguous with no gaps.
    for (let i = 1; i < plan.weeks.length; i++) {
      expect(plan.weeks[i].start.getTime() - plan.weeks[i - 1].end.getTime()).toBe(86_400_000);
    }
  });

  it('finds the current week', () => {
    expect(weekFor(plan, today)?.index).toBe(0);
    expect(buildPlan(topics, today, today, ['imed']).weeks).toEqual([]);
  });
});
