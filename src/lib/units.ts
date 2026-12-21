// Tayad's shelves: where every file ends up.
// Notes are filed by rotation → unit. Clinicals and past papers have their own shelves, still tagged by rotation.

export type Section = 'notes' | 'clinicals' | 'past_papers' | 'skip';

export interface Unit {
  id: string; // 'surg' or 'surg.ortho'
  name: string;
  short?: string;
  /** Words in a file name, folder or first page that point here. Lower case; matched on word starts. */
  keys?: string[];
  /** Stronger words: one alone is enough. */
  strong?: string[];
}

export interface Rotation extends Unit {
  units: Unit[];
}

export const ROTATIONS: Rotation[] = [
  {
    id: 'imed',
    name: 'Internal Medicine',
    short: 'IMed',
    strong: ['internal medicine', 'imed', 'medicine', 'harrison', 'davidson', 'kumar and clark', 'kumar & clark', 'clinical medicine'],
    units: [
      {
        id: 'imed.cardio',
        name: 'Cardiology',
        strong: ['cvs', 'cardiology', 'cardiac', 'heart failure', 'chf', 'hypertension', 'endocarditis', 'myocarditis', 'pericardi', 'cardiomyopath', 'rheumatic fever', 'coronary', 'ihd', 'ischaemic heart', 'ischemic heart', 'ecg', 'electrocardiogram', 'arrhythmi', 'valvular'],
        keys: ['heart', 'angina', 'myocardial infarction', 'atrial', 'murmur'],
      },
      {
        id: 'imed.resp',
        name: 'Respiratory',
        strong: ['respiratory', 'asthma', 'copd', 'bronchiectasis', 'lung abscess', 'pleural', 'pneumonia', 'pulmonary tuberculosis', 'ptb', 'interstitial lung', 'lung ca', 'lung cancer', 'restrictive lung', 'obstructive lung', 'pulmonary embol'],
        keys: ['lung', 'pulmonary', 'bronch', 'cough', 'dyspnoea', 'dyspnea', 'respir'],
      },
      {
        id: 'imed.git',
        name: 'GIT & Liver',
        strong: ['git', 'gastro', 'liver', 'hepat', 'cirrhosis', 'portal hypertension', 'ascites', 'peptic ulcer', 'pepticulcer', 'gerd', 'reflux', 'inflammatory bowel', 'inflammatoryboweldisease', 'ibd', 'crohn', 'ulcerative colitis', 'pancreatitis', 'diarrh', 'malabsorption', 'dyspepsia', 'jaundice', 'liverfailure', 'acutechronicliverfailure'],
        keys: ['bowel', 'oesophag', 'esophag', 'stomach', 'colon', 'biliary', 'gall'],
      },
      {
        id: 'imed.renal',
        name: 'Nephrology',
        strong: ['nephrology', 'nephro', 'renal', 'kidney', 'ckd', 'aki', 'acutekidneyinjury', 'glomerulo', 'glumeronephritis', 'nephrotic', 'nephritic', 'urinary tract infection', 'urinarytractinfection', 'uti', 'dialysis', 'renal calculi', 'nephrolithiasis'],
        keys: ['urine', 'proteinuria', 'electrolyte'],
      },
      {
        id: 'imed.neuro',
        name: 'Neurology',
        strong: ['cns', 'neurology', 'nervous system', 'stroke', 'cva', 'seizure', 'epilep', 'dementia', 'movement disorder', 'parkinson', 'motor neuron', 'peripheral neuropathy', 'neuropathy', 'pns', 'meningitis', 'cns localization', 'myasthenia', 'guillain', 'headache', 'migraine'],
        keys: ['neuro', 'brain', 'spinal', 'coma', 'paralysis'],
      },
      {
        id: 'imed.endo',
        name: 'Endocrinology',
        strong: ['endocrin', 'diabetes mellitus', 'thyroid', 'pituitary', 'hypothalamic', 'adrenal', 'cushing', 'addison', 'acromegaly', 'hormone disorder', 'dka', 'diabetic ketoacidosis'],
        keys: ['diabetes', 'hormone', 'insulin', 'hyperglyc', 'hypoglyc', 'calcium', 'parathyroid'],
      },
      {
        id: 'imed.id',
        name: 'Infectious & Tropical',
        strong: ['tropical medicine', 'hiv', 'aids', 'malaria', 'leishmaniasis', 'typhoid', 'trypanosom', 'schistosom', 'brucell', 'tuberculosis', 'opportunistic', 'sepsis', 'septic', 'infectious disease', 'helminth', 'amoeb', 'cholera', 'rabies', 'tetanus', 'covid', 'kala azar', 'filaria'],
        keys: ['infection', 'fever', 'parasit', 'viral', 'bacterial'],
      },
      {
        id: 'imed.haem',
        name: 'Haematology',
        strong: ['haematology', 'hematology', 'anaemia', 'anemia', 'sickle cell', 'leukaemia', 'leukemia', 'lymphoma', 'myeloma', 'bleeding disorder', 'haemophilia', 'hemophilia', 'thrombocytopen', 'coagulopath', 'dic'],
        keys: ['blood', 'haem', 'hem', 'platelet', 'transfusion'],
      },
      {
        id: 'imed.rheum',
        name: 'Rheumatology',
        strong: ['rheumatology', 'rheumatoid', 'lupus', 'sle', 'gout', 'arthritis', 'vasculitis', 'connective tissue', 'scleroderma', 'marfan', 'mfs', 'ehlers', 'eds', 'spondyl'],
        keys: ['joint', 'autoimmune'],
      },
    ],
  },
  {
    id: 'surg',
    name: 'Surgery',
    short: 'Surg',
    strong: ['surgery', 'surgical', 'srb', 'bailey', 'short practice of surgery', 'manual of surgery'],
    units: [
      {
        id: 'surg.general',
        name: 'General surgery',
        strong: ['hernia', 'appendic', 'intestinal obstruction', 'bowel obstruction', 'anorectal', 'haemorrhoid', 'hemorrhoid', 'fistula', 'fissure', 'peritonitis', 'acute abdomen', 'abdominal trauma', 'gall stones', 'cholecyst', 'thyroid swelling', 'goitre', 'goiter', 'tropical surgery', 'surgical infection', 'abscess', 'stoma', 'colorectal', 'oesophageal cancer', 'gastric cancer', 'swelling', 'lump', 'cyst', 'ulcer'],
        keys: ['abdomen', 'abdominal', 'surgical', 'laparotomy', 'gastro', 'reflux', 'inflammatory bowel', 'peptic', 'bowel', 'oesophag', 'esophag', 'stomach', 'colon', 'small bowel'],
      },
      {
        id: 'surg.ortho',
        name: 'Orthopaedics & Trauma',
        strong: ['ortho', 'orthopaed', 'orthopedic', 'orthobullets', 'fracture', 'dislocation', 'bone tumor', 'bone tumour', 'bone tmors', 'osteomyelitis', 'osteosarcoma', 'scoliosis', 'trauma', 'upper limb', 'lower limb', 'upper_limb', 'lower_limb', 'spine injur', 'chest trauma', 'head injur', 'clubfoot', 'osteoarthritis', 'cast', 'traction', 'polytrauma', 'atls'],
        keys: ['bone', 'limb', 'joint', 'injur', 'injuries', 'splint'],
      },
      {
        id: 'surg.breast',
        name: 'Breast & Endocrine',
        strong: ['breast', 'mastitis', 'fibroadenoma', 'mastectomy', 'thyroidectomy', 'pituitary', 'thyroid', 'adrenal', 'parathyroid'],
        keys: ['nipple', 'axilla'],
      },
      {
        id: 'surg.uro',
        name: 'Urology',
        strong: ['urology', 'scrotal', 'scrotum', 'testis', 'testicular', 'hydrocele', 'varicocele', 'prostate', 'bph', 'bladder', 'urethral stricture', 'renal malignanc', 'wilms', 'urinary retention', 'circumcision', 'undescended', 'torsion', 'renal calculi', 'urolithiasis'],
        keys: ['urinary', 'kidney', 'penis', 'penile'],
      },
      {
        id: 'surg.burns',
        name: 'Burns & Wounds',
        strong: ['burn', 'burns', 'wound', 'leg ulcer', 'skin graft', 'plastic surgery', 'pressure sore', 'keloid'],
        keys: ['healing', 'graft', 'ulcers'],
      },
      {
        id: 'surg.vascular',
        name: 'Vascular & Thoracic',
        strong: ['vascular', 'artery', 'arterial', 'aneurysm', 'varicose', 'dvt', 'deep vein', 'peripheral vascular', 'mediastinum', 'thoracic', 'chest drain', 'empyema', 'pneumothorax', 'limb ischaemia', 'limb ischemia'],
        keys: ['vein', 'venous', 'chest'],
      },
      {
        id: 'surg.periop',
        name: 'Fluids & Peri-op',
        strong: ['fluid', 'electrolyte', 'shock', 'pre-operative', 'preoperative', 'post-operative', 'postoperative', 'perioperative', 'nutrition in surgery', 'tpn', 'blood transfusion', 'surgical safety', 'asepsis', 'sutures', 'aspiration pneumonia'],
        keys: ['fluids', 'operative'],
      },
    ],
  },
  {
    id: 'paeds',
    name: 'Paediatrics',
    short: 'Paeds',
    strong: ['paediatric', 'pediatric', 'paediatrics', 'pediatrics', 'paeds', 'peds', 'paed', 'children', 'child', 'childhood', 'infant', 'neonat', 'newborn', 'nelson'],
    units: [
      {
        id: 'paeds.neonat',
        name: 'Neonatology',
        strong: ['neonat', 'newborn', 'apgar', 'neonatal jaundice', 'rds', 'respiratory distress syndrome', 'cpap', 'prematurity', 'preterm', 'birth asphyxia', 'kangaroo', 'extrauterine life', 'neonatal sepsis'],
        keys: ['baby', 'babies', 'birth'],
      },
      {
        id: 'paeds.emerg',
        name: 'ETAT & Emergencies',
        strong: ['etat', 'triage', 'emergency', 'emergencies', 'resuscitation', 'convulsion', 'convulsions', 'dehydration', 'shock in children', 'paediatric sepsis', 'severe dehydration'],
        keys: ['emergency'],
      },
      {
        id: 'paeds.infect',
        name: 'Infections',
        strong: ['malaria', 'tuberculosis', 'tb', 'pneumonia', 'gastroenteritis', 'meningitis', 'hiv', 'measles', 'sepsis', 'pharyngitis', 'sinusitis', 'otitis', 'immune responses', 'tonsillitis', 'typhoid'],
        keys: ['infection', 'infections'],
      },
      {
        id: 'paeds.nutrition',
        name: 'Nutrition & Growth',
        strong: ['nutrition', 'malnutrition', 'pem', 'kwashiorkor', 'marasmus', 'rickets', 'vitamin', 'growth', 'development', 'developmental', 'milestones', 'breastfeeding', 'stunting', 'wasting'],
        keys: ['feeding', 'diet'],
      },
      {
        id: 'paeds.immun',
        name: 'Immunisation',
        strong: ['vaccin', 'vaccinology', 'immunization', 'immunisation', 'kepi', 'epi'],
        keys: [],
      },
      {
        id: 'paeds.git',
        name: 'GIT & Liver',
        strong: ['liver disease', 'liver failure', 'pancreatitis', 'gerd', 'malabsorption', 'diarrh', 'hepatitis', 'biliary atresia', 'intussusception'],
        keys: ['liver', 'gastro', 'bowel'],
      },
      {
        id: 'paeds.congenital',
        name: 'Genetics & Congenital',
        strong: ['chromosomal', 'genetic', 'down syndrome', 'congenital', 'osteogenesis imperfecta', 'osteogenic imperfecta', 'cardiovascular anatomy', 'gametogenesis', 'cleft', 'spina bifida', 'hydrocephalus'],
        keys: ['syndrome', 'anomal'],
      },
      {
        id: 'paeds.systems',
        name: 'Other systems',
        strong: ['juvenile', 'jdm', 'dermatomyositis', 'ataxia', 'connective', 'nephrotic', 'glomerulonephritis', 'rheumatic', 'sickle cell', 'anaemia', 'asthma', 'cerebral palsy', 'wilms'],
        keys: [],
      },
    ],
  },
  {
    id: 'rh',
    name: 'Reproductive Health',
    short: 'RH',
    strong: ['rh', 'reproductive health', 'obgy', 'obgyn', 'obs and gyn', 'obstetrics and gynaecology', 'ten teachers', '10 teachers'],
    units: [
      {
        id: 'rh.obs',
        name: 'Obstetrics',
        strong: ['obstetric', 'obstetrics', 'obs', 'pregnancy', 'pregnant', 'antenatal', 'labour', 'labor', 'delivery', 'breech', 'presentation', 'antepartum', 'postpartum', 'pph', 'aph', 'eclampsia', 'pre-eclampsia', 'preeclampsia', 'hypertensive disorders', 'rhesus', 'isoimmunization', 'fetal distress', 'foetal distress', 'lactation', 'puerper', 'placenta', 'caesarean', 'cesarean', 'miscarriage', 'abortion', 'ectopic', 'obstetric analgesia', 'partograph', 'dc dutta', 'dutta'],
        keys: ['fetal', 'foetal', 'fetus', 'foetus', 'mother', 'maternal', 'midwife', 'uterine'],
      },
      {
        id: 'rh.gyn',
        name: 'Gynaecology',
        strong: ['gyn', 'gynae', 'gynaecology', 'gynecology', 'gynaecological', 'abnormal uterine bleeding', 'aub', 'fibroid', 'uterine fibroid', 'menopause', 'infertility', 'pelvic organ prolapse', 'prolapse', 'ca vulva', 'vulva', 'cervical tumour', 'cervical cancer', 'cervical tumours', 'ovarian', 'endometrio', 'pid', 'pelvic inflammatory', 'amenorrh', 'menstrua', 'family planning', 'contracepti', 'human sexuality', 'sexuality'],
        keys: ['uterus', 'ovary', 'cervix', 'vagin'],
      },
      {
        id: 'rh.physio',
        name: 'Reproductive physiology',
        strong: ['reproductive physiology', 'reproductive system', 'fertilization', 'fertilisation', 'embryogenesis', 'gametogenesis', 'foetal development', 'fetal development', 'fetoplacental', 'physiology of labor', 'physiology of labour', 'anatomy of the female'],
        keys: ['embryo', 'physiology'],
      },
    ],
  },
  {
    id: 'special',
    name: 'Special units',
    short: 'Special',
    strong: ['special units', 'special unit'],
    units: [
      {
        id: 'special.anaes',
        name: 'Anaesthesia',
        strong: ['anaesthesia', 'anesthesia', 'anaesthetic', 'anesthetic', 'anaesthetist', 'anesthetist', 'airway', 'icu', 'intensive care', 'post anaesthesia', 'pacu', 'local anaesthetics', 'local anesthetics', 'intubation', 'sedation', 'therapeutic hypothermia', 'critical care'],
        keys: ['ventilat', 'oxygen therapy'],
      },
      {
        id: 'special.radio',
        name: 'Radiology',
        strong: ['radiology', 'radiological', 'radiologic', 'radiograph', 'radiography', 'x-ray', 'x ray', 'xray', 'xrays', 'cxr', 'chest x', 'ct scan', 'ct-scan', 'computed tomography', 'mri', 'magnetic resonance', 'ultrasound', 'ultrasonography', 'sonography', 'usg', 'imaging', 'fluoroscopy', 'mammogra', 'contrast studies', 'barium', 'ivu', 'hsg', 'interventional radiology', 'nuclear medicine', 'radiation protection', 'radiation safety'],
        keys: ['scan', 'scans', 'radio', 'film', 'films'],
      },
      {
        id: 'special.derm',
        name: 'Dermatology',
        strong: ['dermatology', 'dermatitis', 'dermatophyt', 'dermatopharmacology', 'eczema', 'psoriasis', 'acne', 'urticaria', 'tinea', 'scabies', 'skin', 'vitiligo', 'pemphig', 'impetigo'],
        keys: ['rash', 'lesion'],
      },
      {
        id: 'special.ent',
        name: 'ENT',
        strong: ['ent', 'ear', 'nose', 'throat', 'epistaxis', 'hearing loss', 'otitis', 'vestibular', 'sinusitis', 'tonsil', 'adenoid', 'laryn', 'pharyn', 'vertigo', 'nasal'],
        keys: ['otolaryng'],
      },
      {
        id: 'special.ophth',
        name: 'Ophthalmology',
        strong: ['ophthalmology', 'opthamology', 'opthalmology', 'ophthalmic', 'eye', 'eyes', 'cataract', 'glaucoma', 'conjunctivitis', 'trachoma', 'retina', 'visual', 'uveitis', 'red eye'],
        keys: ['vision', 'ocular'],
      },
      {
        id: 'special.psych',
        name: 'Psychiatry',
        strong: ['psychiatry', 'psychiatric', 'psychosis', 'schizophren', 'depression', 'bipolar', 'mania', 'anxiety', 'substance', 'mental health', 'delirium'],
        keys: ['psych', 'mental'],
      },
      {
        id: 'special.dental',
        name: 'Dental & Oral',
        strong: ['dental', 'gingiva', 'gingival', 'oral health', 'teeth', 'tooth', 'periodont', 'caries'],
        keys: ['oral', 'mouth'],
      },
    ],
  },
  {
    id: 'pharm',
    name: 'Pharmacology',
    short: 'Pharm',
    strong: ['pharmacology', 'pharmco', 'pahrmco', 'pharmaco', 'drugs', 'antibiotic', 'antibiotics', 'antimicrobial', 'antiretroviral', 'antiviral', 'antipsychotic', 'antidepressant', 'anticoagulant', 'aminoglycoside', 'beta lactam', 'betalactam', 'chloramphenicol', 'tetracycline', 'sulfonamide', 'chemotherapy', 'anticancer', 'dmard', 'haematopoietic agents', 'haematopoeticagents', 'katzung', 'lippincott', 'pharmacokinetic', 'pharmacodynamic', 'therapeutics'],
    keys: ['drug', 'agents', 'dose'],
    units: [],
  },
  {
    id: 'comh',
    name: 'COMH',
    short: 'COMH',
    strong: ['comh', 'community health'],
    units: [
      {
        id: 'comh.econ',
        name: 'Health economics',
        strong: ['health economics', 'economics', 'macroeconomics', 'microeconomics', 'market failure', 'markets', 'grossman', 'demand and supply', 'healthcare demand', 'public and private goods', 'ppc', 'healthcare financing', 'health financing', 'risk pooling', 'ppm', 'managed care', 'financial accounting', 'cost', 'insurance', 'uhc', 'universal health'],
        keys: ['financ', 'budget', 'economic'],
      },
      {
        id: 'comh.mgmt',
        name: 'Leadership & management',
        strong: ['leadership', 'management', 'change management', 'strategic management', 'decision making', 'human resources', 'projects and groups', 'hospital admin', 'organization of health care', 'organisation of health care', 'health systems', 'health service delivery', 'health policy', 'governance', 'supervision'],
        keys: ['manag', 'admin', 'planning'],
      },
      {
        id: 'comh.research',
        name: 'Research & epidemiology',
        strong: ['research methods', 'research', 'epidemiolog', 'biostatistic', 'statistics', 'proposal', 'sampling', 'study design', 'surveillance', 'outbreak'],
        keys: ['data', 'survey'],
      },
      {
        id: 'comh.community',
        name: 'Community & environmental health',
        strong: ['community', 'environmental', 'occupational', 'toxicology', 'envocctoxicology', 'food poisoning', 'water', 'sanitation', 'disaster', 'health promotion', 'health education', 'primary health care', 'phc', 'nutrition programmes', 'school health'],
        keys: ['public health', 'hygiene'],
      },
    ],
  },
];

/** Kinds of clinicals material. */
export const CLINICAL_KINDS = [
  { id: 'history', name: 'History taking & clerking', strong: ['history taking', 'histroy taking', 'history', 'clerking', 'clerk', 'presenting a case', 'case presentation', 'long case', 'short case'] },
  { id: 'exam', name: 'Examination', strong: ['examination', 'physical exam', 'clinical methods', 'clinical method', 'assessment of a newborn', 'inspection', 'palpation'] },
  { id: 'templates', name: 'Templates & forms', strong: ['template', 'proforma', 'checklist', 'form'] },
  { id: 'protocols', name: 'Protocols & guidelines', strong: ['protocol', 'protocols', 'guideline', 'guidelines', 'algorithm', 'pathway', 'who_', 'moh', 'treatment guidelines'] },
  { id: 'osce', name: 'OSCEs & procedures', strong: ['osce', 'osces', 'procedure', 'procedures', 'skills', 'practical'] },
  { id: 'investigations', name: 'Investigations', strong: ['invx', 'investigation', 'investigations', 'lab tests', 'function tests', 'interpretation'] },
] as const;
export type ClinicalKind = (typeof CLINICAL_KINDS)[number]['id'];

export const ALL_UNITS: Unit[] = ROTATIONS.flatMap((r) => [r, ...r.units]);
const byId = new Map(ALL_UNITS.map((u) => [u.id, u]));
export const unitById = (id: string | null | undefined) => (id ? byId.get(id) : undefined);
export const rotationOf = (id: string | null | undefined) => (id ? ROTATIONS.find((r) => r.id === id.split('.')[0]) : undefined);

/** "Surgery › Orthopaedics & Trauma" */
export function unitLabel(id: string | null | undefined): string {
  const r = rotationOf(id);
  if (!r) return 'To sort';
  const u = unitById(id);
  return u && u.id !== r.id ? `${r.short ?? r.name} › ${u.name}` : r.name;
}
