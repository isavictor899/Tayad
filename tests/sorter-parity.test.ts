// The phone sorts in the background with a Java copy of the sorter. These tests keep the two identical.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { javaRules, JAVA_PATH } from '../scripts/export-sorter-rules';
import { sortFile } from '../src/lib/sorter';

const hasJava = (() => {
  try {
    execFileSync('javac', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

const PATHS: [string, number, string?, number?][] = [
  ['INTERNAL MEDICINE/notes/CNS/3A. Stroke.pdf', 2e6],
  ['INTERNAL MEDICINE/Davidsons Principles and Practice of Medicine ( PDFDrive ).pdf', 60e6],
  ['acutekidneyinjury-150410150914-conversion-gate01.ppt', 2e6],
  ['SURGERY/Gastro esophageal Reflux Disease.pptx', 2e6],
  ['SURGERY/_millers-review-of-orthopaedics-9th.pdf', 60e6],
  ['SURGERY/RADIOLOGY/Chest X-ray interpretation.pptx', 2e6],
  ['Abdominal ultrasound.pptx', 2e6],
  ['Treatment of Malaria in children.pptx', 2e6],
  ['RH/10 teachers gyn.pdf', 60e6],
  ['PAEDIATRICS/Gyn clerking Template.pdf', 1e5],
  ['COMH..CLINICAL METHODS/Hutchison-s-Clinical-Methods.pdf', 30e6],
  ['SURGERY/Marked; Ortho Cats(2).pdf', 1e6],
  ['BSc ClinMed Y3T1 CAT I 2025.docx', 1e5],
  ['COMH..CLINICAL METHODS/Captures/Document6 - Word 2025-04-08 07-20-15.mp4', 5e7],
  ['Screenshot_20260714_192809_TikTok.png', 1e5],
  ['kk.pdf', 1e5],
  ['DOC-20250120-WA0049.pdf', 5e6, 'Management of pre-eclampsia and eclampsia in pregnancy. Antenatal care'],
  ['notes/handout.pdf', 3e6, '', 320],
  ['special units/ENT/OTITIS MEDIA (1).pptx', 2e6],
];

describe('Android sorter', () => {
  it('uses the current word lists (run: npx tsx scripts/export-sorter-rules.ts)', () => {
    expect(readFileSync(JAVA_PATH, 'utf8')).toBe(javaRules());
  });

  it.runIf(hasJava)('sorts exactly like the app', () => {
    const out = mkdtempSync(join(tmpdir(), 'tayad-java-'));
    const dir = 'android/app/src/main/java/ke/tayad/app';
    execFileSync('javac', ['-encoding', 'UTF-8', '-d', out, `${dir}/Sorter.java`, `${dir}/SorterRules.java`, 'tests/java/SortCli.java'], { stdio: 'ignore' });
    const input = PATHS.map(([p, s, t, pages]) => `${p}\t${Math.round(s)}\t${t ?? ''}\t${pages ?? 0}`).join('\n') + '\n';
    const lines = execFileSync('java', ['-cp', out, 'ke.tayad.app.SortCli'], { input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'] }).trim().split('\n');
    PATHS.forEach(([path, size, text, pages], i) => {
      const t = sortFile({ path, size: Math.round(size), text: text || undefined, pages });
      expect(JSON.parse(lines[i]), path).toEqual({ section: t.section, unit: t.unit, clinical: t.clinical ?? null, kind: t.kind, confidence: t.confidence, reason: t.reason });
    });
  }, 60_000);
});
