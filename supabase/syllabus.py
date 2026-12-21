"""Tayad syllabus: rotation -> area -> topics. Generates the seed SQL and the app's JSON copy."""
import json, re

def slug(s):
    return re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')

SYLLABUS = {
  'imed': [
    ('Clerkship', 'clerkship', ['The medical long case', 'Presenting a case to the examiner', 'Cardiovascular examination', 'Respiratory examination', 'Abdominal examination', 'Neurological examination']),
    ('Cardiovascular', 'topic', ['Heart failure', 'Hypertension', 'Ischaemic heart disease and ACS', 'Rheumatic heart disease and valve disease', 'Infective endocarditis', 'Arrhythmias and ECG interpretation', 'Pericardial disease']),
    ('Respiratory', 'topic', ['Pneumonia', 'Tuberculosis', 'Asthma', 'COPD', 'Pleural effusion and empyema', 'Bronchiectasis and lung abscess']),
    ('Infectious disease', 'topic', ['HIV and opportunistic infections', 'Malaria', 'Meningitis', 'Sepsis and septic shock', 'Typhoid and brucellosis']),
    ('Gastrointestinal and liver', 'topic', ['Peptic ulcer disease and upper GI bleeding', 'Chronic liver disease and portal hypertension', 'Viral hepatitis', 'Diarrhoeal diseases', 'Ascites and hepatocellular carcinoma']),
    ('Renal', 'topic', ['Acute kidney injury', 'Chronic kidney disease', 'Nephrotic and nephritic syndromes', 'Urinary tract infection and pyelonephritis']),
    ('Endocrine', 'topic', ['Diabetes mellitus', 'DKA and HHS', 'Thyroid disease', 'Adrenal disorders']),
    ('Neurology', 'topic', ['Stroke', 'Seizures and epilepsy', 'Altered consciousness and coma', 'Peripheral neuropathy']),
    ('Haematology', 'topic', ['Anaemia', 'Sickle cell disease', 'Bleeding and clotting disorders', 'Lymphomas and leukaemias']),
    ('Rheumatology', 'topic', ['Rheumatoid arthritis', 'Gout', 'Systemic lupus erythematosus']),
    ('Emergencies', 'topic', ['Poisoning (including organophosphates)', 'Shock and anaphylaxis']),
  ],
  'paeds': [
    ('Clerkship', 'clerkship', ['Paediatric history (birth, development, immunisation, nutrition)', 'Paediatric examination', 'Neonatal examination']),
    ('Neonatology', 'topic', ['Newborn assessment and APGAR', 'Neonatal sepsis', 'Neonatal jaundice', 'Prematurity and respiratory distress syndrome', 'Birth asphyxia and HIE']),
    ('Growth, development and nutrition', 'topic', ['Growth monitoring and growth charts', 'Developmental milestones', 'Breastfeeding and complementary feeding', 'Severe acute malnutrition', 'Rickets and micronutrient deficiencies']),
    ('Immunisation', 'topic', ['KEPI immunisation schedule', 'Vaccine-preventable diseases']),
    ('Emergencies (ETAT+)', 'topic', ['Triage and resuscitation (ETAT+)', 'Shock and dehydration', 'Convulsions', 'Severe anaemia and transfusion']),
    ('Infections', 'topic', ['Pneumonia (IMCI)', 'Diarrhoea and dehydration', 'Malaria in children', 'Meningitis in children', 'Paediatric HIV', 'Paediatric tuberculosis']),
    ('Cardiac', 'topic', ['Congenital heart disease', 'Rheumatic fever']),
    ('Renal', 'topic', ['Nephrotic syndrome in children', 'Acute glomerulonephritis']),
    ('Neurology', 'topic', ['Cerebral palsy', 'Febrile convulsions']),
    ('Haematology and oncology', 'topic', ['Sickle cell disease in children', 'Burkitt lymphoma', 'Wilms tumour (nephroblastoma)', 'Acute lymphoblastic leukaemia']),
  ],
  'rh': [
    ('Clerkship', 'clerkship', ['Obstetric history and examination', 'Gynaecological history and examination']),
    ('Antenatal care', 'topic', ['Focused antenatal care and ANC profile', 'Anaemia in pregnancy', 'HIV in pregnancy and PMTCT', 'Malaria in pregnancy']),
    ('Early pregnancy', 'topic', ['Abortion and post-abortion care', 'Ectopic pregnancy', 'Hyperemesis gravidarum', 'Gestational trophoblastic disease']),
    ('Labour', 'topic', ['Normal labour and the partograph', 'Prolonged and obstructed labour', 'Malpresentation and malposition', 'Caesarean section and VBAC', 'Induction of labour']),
    ('Obstetric emergencies', 'topic', ['Postpartum haemorrhage', 'Antepartum haemorrhage', 'Pre-eclampsia and eclampsia', 'Cord prolapse and shoulder dystocia', 'Uterine rupture']),
    ('Puerperium', 'topic', ['Normal puerperium', 'Puerperal sepsis']),
    ('Medical disorders in pregnancy', 'topic', ['Diabetes in pregnancy', 'Heart disease in pregnancy']),
    ('Gynaecology', 'topic', ['Abnormal uterine bleeding', 'Uterine fibroids', 'PID and sexually transmitted infections', 'Infertility', 'Amenorrhoea', 'Ovarian tumours', 'Cervical cancer and screening', 'Pelvic organ prolapse']),
    ('Family planning', 'topic', ['Contraceptive methods', 'Family planning counselling']),
  ],
  'surg': [
    ('History stations', 'osce', ['Acute abdomen history', 'Lump history', 'Breast lump history', 'Dysphagia and GI bleeding history', 'Lower urinary tract symptoms history', 'Trauma history']),
    ('Examination stations', 'osce', ['Abdominal examination', 'Hernia examination', 'Breast examination', 'Thyroid and neck examination', 'Lump and ulcer examination', 'Peripheral vascular and varicose veins examination', 'Scrotal examination']),
    ('Procedure stations', 'osce', ['Urethral catheterisation', 'Suturing and knot tying', 'Nasogastric tube insertion', 'IV cannulation', 'Wound care and dressing', 'Scrubbing, gowning and gloving']),
    ('Trauma and emergencies', 'osce', ['ATLS primary survey', 'Burns assessment and fluids', 'Fracture management principles', 'Head injury and GCS']),
    ('Data interpretation', 'osce', ['Abdominal and chest X-rays', 'Lab results (FBC, U&E, LFTs)', 'Arterial blood gas basics', 'Surgical instruments']),
    ('Communication', 'osce', ['Informed consent', 'Breaking bad news', 'Pre-operative assessment']),
    ('Common surgical conditions', 'osce', ['Appendicitis', 'Intestinal obstruction', 'Perforated peptic ulcer', 'Benign prostatic hyperplasia']),
  ],
}

rows, pos = [], 0
for rot, areas in SYLLABUS.items():
    for area, kind, names in areas:
        for n in names:
            pos += 1
            rows.append({'id': f'{rot}-{slug(area)}-{slug(n)}'[:90], 'rotation': rot, 'area': area, 'name': n, 'kind': kind, 'position': pos})

ids = [r['id'] for r in rows]
assert len(ids) == len(set(ids)), 'duplicate topic ids'
q = lambda s: "'" + s.replace("'", "''") + "'"
values = ',\n'.join(f"({q(r['id'])}, {q(r['rotation'])}, {q(r['area'])}, {q(r['name'])}, {q(r['kind'])}, {r['position']})" for r in rows)
open('supabase/migrations/002_tayad_syllabus.sql', 'w').write(
    '-- Generated by supabase/syllabus.py\ninsert into public.tayad_topics (id, rotation, area, name, kind, position) values\n'
    + values + '\non conflict (id) do update set rotation = excluded.rotation, area = excluded.area, name = excluded.name, kind = excluded.kind, position = excluded.position;\n')
open('src/data/syllabus.json', 'w').write(json.dumps(rows, indent=1) + '\n')
from collections import Counter
print(len(rows), 'topics', Counter(r['rotation'] for r in rows))
