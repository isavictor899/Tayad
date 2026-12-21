import { describe, expect, it } from 'vitest';
import { CONFIDENT, sortFile } from '../src/lib/sorter';

// Real file and folder names from a clinical medicine notes folder (lecturer names removed).
const cases: [path: string, section: string, unit: string | null, extra?: Partial<{ kind: string; clinical: string; unsure: boolean }>][] = [
  ['INTERNAL MEDICINE/notes/CNS/3A. Stroke.pdf', 'notes', 'imed.neuro'],
  ['INTERNAL MEDICINE/notes/CVS/Infective Endocarditis.pdf', 'notes', 'imed.cardio'],
  ['INTERNAL MEDICINE/notes/Respiratory/Pleural Effusion (1).pdf', 'notes', 'imed.resp'],
  ['INTERNAL MEDICINE/sem 1/IHD.pdf', 'notes', 'imed.cardio'],
  ['INTERNAL MEDICINE/A. Group 1 Hypothalamic and Pituitary hormone disorders.pptx', 'notes', 'imed.endo'],
  ['INTERNAL MEDICINE/Davidsons Principles and Practice of Medicine ( PDFDrive ).pdf', 'notes', 'imed', { kind: 'textbook' }],
  ['HARRISON\'S Manual of Medicine 20th Ed.pdf', 'notes', 'imed', { kind: 'textbook' }],
  ['acutekidneyinjury-150410150914-conversion-gate01.ppt', 'notes', 'imed.renal'],
  ['CKD.pptx', 'notes', 'imed.renal'],
  ['pepticulcer-160130225146 (1).pptx', 'notes', 'imed.git'],
  ['GROUP 7 MFS & EDS.pptx', 'notes', 'imed.rheum'],
  ['SURGERY/1.GROIN HERNIAS.ppt', 'notes', 'surg.general'],
  ['SURGERY/Gastro esophageal Reflux Disease.pptx', 'notes', 'surg.general'],
  ['SURGERY/BREAST CANCER 2026.pptx', 'notes', 'surg.breast'],
  ['SURGERY/Upper_limb_injuries.ppt', 'notes', 'surg.ortho'],
  ['Benign bone tumors.pptx', 'notes', 'surg.ortho'],
  ['scoliosis.pptx', 'notes', 'surg.ortho'],
  ['SURGERY/SCROTAL MASSES AND RENAL MALIGNANCIES.pptx', 'notes', 'surg.uro'],
  ['9. Burns.pptx', 'notes', 'surg.burns'],
  ['SURGERY/mediastinum.pdf', 'notes', 'surg.vascular'],
  ['SURGERY/fluid and electrolytes.pdf', 'notes', 'surg.periop'],
  ['SURGERY/_millers-review-of-orthopaedics-9th.pdf', 'notes', 'surg.ortho', { kind: 'textbook' }],
  ['SURGERY/27th-Bailey-Loves-Short-Practice-of-Surgery-27th.pdf', 'notes', 'surg', { kind: 'textbook' }],
  ['PAEDIATRICS/10. Neonatal Jaundice.pdf', 'notes', 'paeds.neonat'],
  ['PAEDIATRICS/Vaccinology.pptx', 'notes', 'paeds.immun'],
  ['Treatment of Malaria in children.pptx', 'notes', 'paeds.infect'],
  ['PAEDIATRICS/Paediatrics convulsions.pptx', 'notes', 'paeds.emerg'],
  ['PAEDIATRICS/Chromosomal disorder.pptx', 'notes', 'paeds.congenital'],
  ['RH/ANTEPARTUM HEMORRHAGE.pptx', 'notes', 'rh.obs'],
  ['RH/UTERINE FIBROID.pptx', 'notes', 'rh.gyn'],
  ['RH/Fertilization 2.pptx', 'notes', 'rh.physio'],
  ['RH/10 teachers gyn.pdf', 'notes', 'rh.gyn', { kind: 'textbook' }],
  ['WPS Office-2025-05-19 09.54/NORMAL PREGNANCY.pptx', 'notes', 'rh.obs'],
  ['special units/ANESTHESIA/AIRWAY ASSESSMENT.pptx', 'notes', 'special.anaes'],
  ['special units/ENT/OTITIS MEDIA (1).pptx', 'notes', 'special.ent'],
  ['special units/dermatology/ATOPIC DERMATITIS.pptx', 'notes', 'special.derm'],
  ['special units/OPTHAMOLOGY.pdf', 'notes', 'special.ophth'],
  ['PSYCHIATRY-WPS Office.pptx', 'notes', 'special.psych'],
  ['LOCAL ANAESTHETICS.pptx', 'notes', 'special.anaes'],
  ['PAHRMCO/betalactamantibiotics-190306070141.pptx', 'notes', 'pharm'],
  ['PAHRMCO/katzung-pharmacology.pdf', 'notes', 'pharm', { kind: 'textbook' }],
  ['2025- COMH 421-topic 7-macroeconomics.docx', 'notes', 'comh.econ'],
  ['COMH..CLINICAL METHODS/2025- COMH 321-topic 1- leadership and management.docx', 'notes', 'comh.mgmt'],
  ['EnvOccToxicology.pptx', 'notes', 'comh.community'],
  // Clinicals
  ['INTERNAL MEDICINE/notes/Clinical Methods_/Clinical Methods I-Introduction and Histroy Taking.pdf', 'clinicals', 'imed', { clinical: 'history' }],
  ['INTERNAL MEDICINE/notes/CNS/1A. Nervous system Examination.pdf', 'clinicals', 'imed.neuro', { clinical: 'exam' }],
  ['COMH..CLINICAL METHODS/Hutchison-s-Clinical-Methods--An-Integrated-Approach-to-Clinical-Practice.pdf', 'clinicals', null, { clinical: 'exam' }],
  ['PAEDIATRICS/Gyn clerking Template.pdf', 'clinicals', 'rh.gyn', { clinical: 'history' }],
  ['Basic Obstetric Protocol_Shareable.pdf', 'clinicals', 'rh.obs', { clinical: 'protocols' }],
  ['SURGERY/Orthopaedic OSCE (1).pptx', 'clinicals', 'surg.ortho', { clinical: 'osce' }],
  ['RH/INVX IN OBGY..pptx', 'clinicals', 'rh', { clinical: 'investigations' }],
  // Past papers
  ['SURGERY/Marked; Ortho Cats(2).pdf', 'past_papers', 'surg.ortho'],
  ['SURGERY/orthopaedics_mcqs.pdf', 'past_papers', 'surg.ortho'],
  ['INTERNAL MEDICINE/IMED_pps_exam_vv_red-1.docx', 'past_papers', 'imed'],
  ['BSc ClinMed Y3T1 CAT I 2025.docx', 'past_papers', null],
  // Not notes
  ['COMH..CLINICAL METHODS/Captures/Document6 - Word 2025-04-08 07-20-15.mp4', 'skip', null],
  ['resume.pdf', 'skip', null],
  ['Screenshot_20260714_192809_TikTok.png', 'skip', null],
  ['FEE STRUCTURE-2022 GROUP.xls', 'skip', null],
  ['Python for Data Analysis - O\'Reilly .pdf', 'skip', null],
  ['~$scoliosis.pptx', 'skip', null],
  // Unclear names go to "To sort"
  ['kk.pdf', 'notes', null, { unsure: true }],
  ['group 11.pptx', 'notes', null, { unsure: true }],
  ['id2.docx', 'notes', null, { unsure: true }],
];

describe('sorting real notes', () => {
  it.each(cases)('%s', (path, section, unit, extra = {}) => {
    const r = sortFile({ path, size: /textbook|davidson|harrison|bailey|katzung|millers|teachers/i.test(path) ? 60e6 : 2e6 });
    expect({ section: r.section, unit: r.unit }).toEqual({ section, unit });
    if (extra.kind) expect(r.kind).toBe(extra.kind);
    if (extra.clinical) expect(r.clinical).toBe(extra.clinical);
    if (extra.unsure) expect(r.confidence).toBeLessThan(CONFIDENT);
    else if (section !== 'skip') expect(r.confidence).toBeGreaterThanOrEqual(CONFIDENT);
  });

  it('uses the first page when the name says nothing', () => {
    const r = sortFile({ path: 'DOC-20250120-WA0049.pdf', size: 5e6, text: 'Management of pre-eclampsia and eclampsia in pregnancy. Antenatal care…' });
    expect(r.unit).toBe('rh.obs');
    expect(r.confidence).toBeGreaterThanOrEqual(CONFIDENT);
  });
});

describe('radiology', () => {
  it.each([
    ['SURGERY/RADIOLOGY/Chest X-ray interpretation.pptx', 'special.radio'],
    ['special units/radiology/Basics of CT and MRI.pdf', 'special.radio'],
    ['Abdominal ultrasound.pptx', 'special.radio'],
    ['RADIOLOGY NOTES.docx', 'special.radio'],
  ])('%s', (path, unit) => {
    const r = sortFile({ path, size: 2e6 });
    expect(r.unit).toBe(unit);
    expect(r.confidence).toBeGreaterThanOrEqual(CONFIDENT);
  });
});
