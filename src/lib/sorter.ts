// Decides where a file belongs, from its folder, its name and (when available) the start of its text.
// No AI: word lists in units.ts. Every decision carries a reason and a confidence so the app can
// file confident ones straight away and send the rest to "To sort".

import { CLINICAL_KINDS, ROTATIONS, unitById, type ClinicalKind, type Rotation, type Section, type Unit } from './units';

export type FileKind = 'lecture' | 'textbook' | 'paper' | 'guide' | 'image' | 'other';

export interface SortInput {
  /** Path inside the connected folder, with "/" between folders, ending in the file name. */
  path: string;
  size: number;
  /** First few thousand characters of text, if read. */
  text?: string;
  pages?: number;
}

export interface SortResult {
  section: Section;
  unit: string | null; // 'surg.ortho', 'surg' or null (to sort)
  clinical?: ClinicalKind;
  kind: FileKind;
  confidence: number; // 0–1; ≥ 0.6 is filed without asking
  reason: string;
}

export const CONFIDENT = 0.6;

export const NOTE_EXT = new Set(['pdf', 'docx', 'doc', 'pptx', 'ppt', 'txt', 'md', 'rtf', 'odt', 'odp', 'epub']);
export const IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'webp', 'heic', 'gif', 'bmp']);
export const NEVER_EXT = new Set(['mp4', 'mkv', 'mov', 'avi', 'mp3', 'm4a', 'wav', 'exe', 'msi', 'zip', 'rar', '7z', 'ini', 'tmp', 'lnk', 'apk', 'iso', 'db', 'xls', 'xlsx', 'csv', 'json', 'html', 'js', 'py']);

export const SKIP_NAME = [
  /^~\$/, /^\./, /^~wrl/i, /desktop\.ini$/i, /thumbs\.db$/i,
  /\bresume\b/i, /\bcv\b/i, /curriculum vitae/i, /fee structure/i, /\breceipt\b/i, /\binvoice\b/i,
  /^screenshot/i, /tiktok/i, /whatsapp image/i, /\bcaptures?\//i,
  /python for data/i, /o'reilly/i, /portfolio/i, /chat seller/i, /google chrome/i, /- word \d{4}/i,
];

export const PAST_PAPER = /(\bpast ?papers?\b|\bpps?\b|\bpp\d|\bcats?\b|\bcat ?\d|\bcat ?i+\b|\bexams?\b|\bend ?(of ?)?(term|sem|semester|year)\b|\bmcqs?\b|_mcqs|mcqs_|\bsaqs?\b|\bemqs?\b|\bself[- ]assessment\b|\brevision questions\b|\bquiz\b|\bmock\b|\bsupp\b|\bsupplementary\b|\bmarking scheme\b|\bquestions?\b.*\banswers?\b|\bans\b)/i;

export const TEXTBOOK =
  /(davidson|harrison|kumar and clark|kumar & clark|nelson|bailey|love'?s short practice|srb|miller'?s|orthobullets|dutta|ten teachers|10 teachers|katzung|lippincott|hutchison|guyton|robbins|oxford handbook|textbook|manual of|principles and practice|essentials of|short practice of|illustrated reviews|clinical medicine, \d|\bedition\b|\d+(st|nd|rd|th) ed\b|pdfdrive|medicalstudyzone)/i;

/** Lower-case words of a path or text, with separators turned into spaces, ready for matching. */
export function normalise(s: string): string {
  return ` ${s
    .toLowerCase()
    .replace(/\.[a-z0-9]{2,5}$/, '')
    .replace(/[_\-–—.,;:()[\]{}'’"!?&+/\\]+/g, ' ')
    .replace(/\d{6,}/g, ' ') // slideshare-style ids
    .replace(/\s+/g, ' ')
    .trim()} `;
}

/** Does a word or phrase appear at a word start? Short words (3 letters or fewer, like "ent", "tb") must be whole words. */
const has = (hay: string, w: string) => hay.includes(w.length <= 3 ? ` ${w} ` : ` ${w}`);

/** How strongly a unit's words appear in some text. Matches at word starts so "ent" doesn't hit "patient". */
function score(unit: Unit, hay: string, strongWeight = 3, keyWeight = 1): { score: number; hits: string[] } {
  let s = 0;
  const hits: string[] = [];
  for (const w of unit.strong ?? []) if (has(hay, w)) (s += strongWeight), hits.push(w);
  for (const w of unit.keys ?? []) if (has(hay, w)) (s += keyWeight), hits.push(w);
  return { score: s, hits };
}

/** Rotation words ("children", "pregnancy"...) count towards every unit of that rotation. */
function scoreWithRotation(unit: Unit, hay: string) {
  const own = score(unit, hay);
  const rot = ROTATIONS.find((r) => r.id === unit.id.split('.')[0]);
  if (!rot || rot.id === unit.id || own.score === 0) return own;
  const r = score(rot, hay);
  return { score: own.score + r.score, hits: [...own.hits, ...r.hits] };
}

function bestUnit(units: Unit[], hay: string) {
  let best: { unit: Unit; score: number; hits: string[] } | null = null;
  let second = 0;
  for (const u of units) {
    const r = scoreWithRotation(u, hay);
    if (!best || r.score > best.score) {
      second = best?.score ?? 0;
      best = { unit: u, ...r };
    } else if (r.score > second) second = r.score;
  }
  return best && best.score > 0 ? { ...best, margin: best.score - second } : null;
}

/** Which rotation the folders point to (the deepest folder that names one wins). */
function rotationFromFolders(folders: string[]): { rot: Rotation; unit?: Unit; folder: string } | null {
  for (let i = folders.length - 1; i >= 0; i--) {
    const hay = normalise(folders[i]);
    for (const r of ROTATIONS) {
      const u = bestUnit(r.units, hay);
      if (u && score(u.unit, hay).score >= 3) return { rot: r, unit: u.unit, folder: folders[i] };
    }
    for (const r of ROTATIONS) if (score(r, hay).score >= 3) return { rot: r, folder: folders[i] };
  }
  return null;
}

/** Folder hints for the shelves themselves. */
export const FOLDER_PAPERS = /(past ?papers?|\bpps?\b|\bcats?\b|exams?|revision)/i;
export const FOLDER_CLINICALS = /(clinicals?|clerkship|clerking|clinical methods|osce)/i;

export function sortFile(input: SortInput): SortResult {
  const parts = input.path.split('/').filter(Boolean);
  const fileName = parts.pop() ?? input.path;
  const folders = parts;
  const ext = fileName.includes('.') ? fileName.split('.').pop()!.toLowerCase() : '';
  const name = normalise(fileName);
  const text = input.text ? normalise(input.text.slice(0, 8000)) : '';
  const full = input.path;

  // 1. Things that are not notes.
  if (NEVER_EXT.has(ext) || SKIP_NAME.some((r) => r.test(fileName) || r.test(full))) {
    return { section: 'skip', unit: null, kind: 'other', confidence: 0.95, reason: NEVER_EXT.has(ext) ? `.${ext} files aren't notes` : 'Not study material' };
  }
  const isImage = IMAGE_EXT.has(ext);
  if (!NOTE_EXT.has(ext) && !isImage) return { section: 'skip', unit: null, kind: 'other', confidence: 0.8, reason: `.${ext || 'unknown'} file` };

  // 2. Which shelf.
  const folderHay = folders.join(' / ');
  const paper = PAST_PAPER.test(` ${fileName.replace(/[_.-]+/g, ' ')} `) || FOLDER_PAPERS.test(folderHay);
  const clinical = (() => {
    if (paper) return null;
    // Look in the file name first, then the folders.
    const clinicalFolders = folders.filter((f) => !ROTATIONS.some((r) => score(r, normalise(f)).score >= 3));
    for (const hay of [name, normalise(clinicalFolders.join(' / '))]) {
      for (const k of CLINICAL_KINDS) if (k.strong.some((w) => has(hay, w))) return k.id;
    }
    return FOLDER_CLINICALS.test(folderHay) && /clinical methods/i.test(fileName) ? ('exam' as ClinicalKind) : null;
  })();
  const section: Section = paper ? 'past_papers' : clinical ? 'clinicals' : 'notes';

  // 3. Kind.
  const mb = input.size / 1e6;
  const kind: FileKind = isImage
    ? 'image'
    : paper
      ? 'paper'
      : clinical === 'protocols'
        ? 'guide'
        : ext === 'pdf' && (TEXTBOOK.test(fileName) || mb > 25 || (input.pages ?? 0) > 200)
          ? 'textbook'
          : 'lecture';

  // 4. Which rotation and unit.
  const fromFolder = rotationFromFolders(folders);
  const allUnits = ROTATIONS.flatMap((r) => [r, ...r.units]);
  // A rotation-level match ("Surgery", "children") is refined to a unit when the name allows.
  const refine = (m: ReturnType<typeof bestUnit>, hay: string) => {
    if (!m || m.unit.id.includes('.')) return m;
    const rot = ROTATIONS.find((r) => r.id === m.unit.id)!;
    const sub = rot.units.length ? bestUnit(rot.units, hay) : null;
    return sub ? { ...sub, margin: Math.max(sub.margin, m.margin) } : m;
  };
  const byName = refine(bestUnit(allUnits, name), name);
  const byText = text ? refine(bestUnit(allUnits, text), text) : null;
  const rotOf = (u: Unit) => ROTATIONS.find((r) => r.id === u.id.split('.')[0])!;

  let unit: string | null = null;
  let confidence = 0;
  let reason = '';

  if (fromFolder) {
    const rot = fromFolder.rot;
    // Inside a rotation's folder: look for the unit within that rotation.
    const inRot = rot.units.length ? bestUnit(rot.units, name) ?? (text ? bestUnit(rot.units, text) : null) : null;
    // A file can sit in the wrong rotation's folder (e.g. a gyn template inside Paediatrics). Only move it
    // if its own name points strongly at another rotation and not at all at this one.
    const nameRotScore = score(rot, name).score + (inRot && inRot.unit.id.startsWith(rot.id) ? inRot.score : 0);
    if (byName && rotOf(byName.unit).id !== rot.id && byName.score >= 3 && nameRotScore === 0 && /gyn|obstetric|obgy|pregnan/.test(name)) {
      unit = byName.unit.id;
      confidence = 0.65;
      reason = `Name says ${byName.hits.slice(0, 2).join(', ')}`;
    } else if (fromFolder.unit) {
      unit = fromFolder.unit.id;
      confidence = 0.95;
      reason = `In your “${fromFolder.folder}” folder`;
    } else if (inRot) {
      unit = inRot.unit.id;
      confidence = inRot.score >= 3 ? 0.85 : 0.7;
      reason = `In “${fromFolder.folder}”, about ${inRot.hits.slice(0, 2).join(', ')}`;
    } else {
      unit = rot.id;
      confidence = 0.8;
      reason = `In your “${fromFolder.folder}” folder`;
    }
  } else {
    // Loose file: decide from its name, then its first page.
    const pick = byName && (byName.score >= 3 || !byText) ? byName : byText ?? byName;
    if (pick) {
      const fromText = pick === byText && pick !== byName;
      unit = pick.unit.id;
      const strong = pick.score >= 3;
      const clear = pick.margin >= 2;
      confidence = strong && clear ? (fromText ? 0.7 : 0.8) : strong ? 0.6 : 0.4;
      // Agreement between name and text raises confidence.
      if (byName && byText && rotOf(byName.unit).id === rotOf(byText.unit).id) confidence = Math.max(confidence, 0.8);
      reason = `${fromText ? 'First page' : 'Name'} mentions ${pick.hits.slice(0, 2).join(', ')}`;
    }
  }

  // Textbooks usually cover a whole rotation: keep a unit only when the book's name names one (e.g. "orthopaedics").
  if (kind === 'textbook' && unit?.includes('.')) {
    const own = unitById(unit);
    if (!own || score(own, name).score < 3) unit = unit.split('.')[0];
  }

  // COMH has no clinicals: a clinical methods file in a mixed "COMH / clinical methods" folder has no rotation.
  if (section === 'clinicals' && unit?.startsWith('comh')) unit = null;

  // Clinicals and past papers may have no rotation (e.g. a general clinical methods book): that's fine.
  if (section !== 'notes' && !unit) {
    confidence = Math.max(confidence, 0.7);
    reason = reason || (section === 'clinicals' ? 'Clinical skills material' : 'Looks like a past paper');
  }
  if (!unit && section === 'notes') reason = 'Name and folder give no unit';
  if (isImage && !fromFolder) confidence = Math.min(confidence, 0.4);

  return { section, unit, clinical: clinical ?? undefined, kind, confidence: Math.round(confidence * 100) / 100, reason };
}
