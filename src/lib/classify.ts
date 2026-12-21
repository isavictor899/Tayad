import type { DocKind, Rotation, Topic } from './types';

/** Folder and file names are the strongest signal: most people already sort notes by rotation. */
const ROTATION_PATTERNS: [Rotation, RegExp][] = [
  ['paeds', /\b(paed|paediatric|pediatric|peds|child(ren)?|neonat\w*|newborn|imci|etat)\w*/i],
  ['rh', /\b(rh|obs|obstetric\w*|gyn\w*|gynae\w*|reproductive|labou?r|pregnan\w*|antenatal|postnatal|puerper\w*|family planning)\b/i],
  ['surg', /\b(surg\w*|osce|trauma|ortho\w*)\b/i],
  ['imed', /\b(imed|internal med\w*|medicine|med)\b/i],
];

export function guessRotation(path: string, text = ''): Rotation | null {
  const p = path.replace(/[_\-./\\]+/g, ' ');
  for (const [rot, re] of ROTATION_PATTERNS) if (re.test(p)) return rot;
  if (!text) return null;
  // Fall back to counting tell-tale words in the content.
  const sample = text.slice(0, 6000);
  let best: Rotation | null = null;
  let bestScore = 0;
  for (const [rot, re] of ROTATION_PATTERNS) {
    const n = (sample.match(new RegExp(re.source, 'gi')) ?? []).length;
    if (n > bestScore) {
      best = rot;
      bestScore = n;
    }
  }
  return bestScore >= 3 ? best : null;
}

export function guessKind(fileName: string, folder: string, pages?: number): DocKind {
  const s = `${folder} ${fileName}`;
  if (/past.?papers?|\bexams?\b|\bcat\b|end.?sem|\bese\b|revision questions/i.test(s)) return 'past_paper';
  if (/clerk/i.test(s)) return 'clerkship';
  if ((pages ?? 0) >= 150) return 'book';
  return 'notes';
}

const STOP = new Set(['and', 'the', 'of', 'in', 'with', 'for', 'to', 'including', 'history', 'examination', 'children', 'disease', 'diseases', 'syndrome', 'syndromes', 'management', 'principles', 'basics']);

/** Common abbreviations so "PPH" finds "Postpartum haemorrhage" and so on. */
const SYNONYMS: Record<string, string[]> = {
  'postpartum-haemorrhage': ['pph', 'postpartum hemorrhage'],
  'antepartum-haemorrhage': ['aph', 'placenta praevia', 'abruptio'],
  'pre-eclampsia-and-eclampsia': ['preeclampsia', 'eclampsia', 'magnesium sulphate'],
  'ischaemic-heart-disease-and-acs': ['acs', 'myocardial infarction', 'angina'],
  'dka-and-hhs': ['dka', 'ketoacidosis'],
  'copd': ['chronic obstructive'],
  'hiv-and-opportunistic-infections': ['hiv', 'art', 'cryptococcal'],
  'paediatric-hiv': ['hiv'],
  'tuberculosis': ['tb', 'ptb'],
  'paediatric-tuberculosis': ['tb'],
  'severe-acute-malnutrition': ['sam', 'kwashiorkor', 'marasmus'],
  'kepi-immunisation-schedule': ['kepi', 'immunization', 'vaccines'],
  'triage-and-resuscitation-etat': ['etat', 'triage'],
  'pneumonia-imci': ['imci'],
  'newborn-assessment-and-apgar': ['apgar'],
  'birth-asphyxia-and-hie': ['asphyxia', 'hie'],
  'prematurity-and-respiratory-distress-syndrome': ['rds', 'preterm', 'surfactant'],
  'pid-and-sexually-transmitted-infections': ['pid', 'sti', 'pelvic inflammatory'],
  'normal-labour-and-the-partograph': ['partograph', 'partogram'],
  'caesarean-section-and-vbac': ['caesarean', 'cesarean', 'vbac'],
  'abortion-and-post-abortion-care': ['abortion', 'miscarriage', 'mva'],
  'atls-primary-survey': ['atls', 'primary survey', 'abcde'],
  'head-injury-and-gcs': ['gcs', 'glasgow coma'],
  'benign-prostatic-hyperplasia': ['bph', 'prostate'],
  'arrhythmias-and-ecg-interpretation': ['ecg', 'atrial fibrillation'],
  'urethral-catheterisation': ['catheter', 'catheterization'],
  'stroke': ['cva', 'hemiplegia', 'hemiparesis'],
};

function terms(t: Topic): string[] {
  const slug = t.id.split('-').slice(2).join('-');
  const words = t.name
    .toLowerCase()
    .replace(/[()]/g, ' ')
    .split(/[^a-z0-9+]+/)
    .filter((w) => w.length >= 4 && !STOP.has(w));
  const syn = Object.entries(SYNONYMS).find(([k]) => slug.endsWith(k))?.[1] ?? [];
  return [...new Set([...words, ...syn])];
}

function count(hay: string, term: string): number {
  const re = new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'gi');
  return (hay.match(re) ?? []).length;
}

/** Best syllabus topic for a section, or null when nothing fits clearly. */
export function guessTopic(topics: Topic[], rotation: Rotation | null, heading: string | null, text: string): string | null {
  const head = (heading ?? '').toLowerCase();
  const body = text.slice(0, 4000).toLowerCase();
  let best: { id: string; score: number } | null = null;
  let second = 0;
  for (const t of topics) {
    if (rotation && t.rotation !== rotation) continue;
    const ts = terms(t);
    if (!ts.length) continue;
    let score = 0;
    for (const term of ts) {
      if (count(head, term)) score += 4;
      score += Math.min(3, count(body, term));
    }
    // Reward matching most of a topic's words, not one common word.
    score *= ts.filter((term) => count(head, term) || count(body, term)).length / ts.length;
    if (!best || score > best.score) {
      second = best?.score ?? 0;
      best = { id: t.id, score };
    } else if (score > second) second = score;
  }
  return best && best.score >= 3 && best.score > second * 1.2 ? best.id : null;
}
