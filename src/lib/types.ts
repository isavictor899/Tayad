export type Rotation = 'imed' | 'paeds' | 'rh' | 'surg';

export const ROTATIONS: { id: Rotation; name: string; short: string; note?: string }[] = [
  { id: 'imed', name: 'Internal Medicine', short: 'IMed' },
  { id: 'paeds', name: 'Paediatrics', short: 'Paeds' },
  { id: 'rh', name: 'Reproductive Health', short: 'RH' },
  { id: 'surg', name: 'Surgery', short: 'Surg', note: 'OSCE stations only' },
];

export const rotationName = (r: Rotation | null | undefined) => ROTATIONS.find((x) => x.id === r)?.short ?? 'Unfiled';

export type TopicKind = 'topic' | 'clerkship' | 'osce';

export interface Topic {
  id: string;
  rotation: Rotation;
  area: string;
  name: string;
  kind: TopicKind;
  position: number;
}

export type FileType = 'pdf' | 'docx' | 'pptx' | 'image' | 'text' | 'note';
export type DocKind = 'notes' | 'book' | 'clerkship' | 'past_paper' | 'own_note';

export interface ExtractedSection {
  heading: string | null;
  html: string;
  text: string;
  pageFrom?: number;
  pageTo?: number;
}

export interface Extracted {
  title: string;
  fileType: FileType;
  pages?: number;
  needsOcr: boolean;
  sections: ExtractedSection[];
}

export interface DocumentRow {
  id: string;
  title: string;
  file_name: string | null;
  file_type: FileType;
  kind: DocKind;
  rotation: Rotation | null;
  topic_id: string | null;
  folder: string | null;
  hash: string | null;
  pages: number | null;
  size_bytes: number | null;
  status: 'ready' | 'needs_ocr' | 'processing' | 'error';
  error: string | null;
  created_at: string;
}

export interface SectionRow {
  id: string;
  document_id: string;
  topic_id: string | null;
  position: number;
  heading: string | null;
  page_from: number | null;
  page_to: number | null;
  content_html: string;
  content_text: string;
  ai_draft: boolean;
  verified: boolean;
  starred: boolean;
  updated_at: string;
}

export type CardKind = 'flash' | 'mcq' | 'saq';

export interface CardRow {
  id: string;
  topic_id: string | null;
  section_id: string | null;
  kind: CardKind;
  prompt: string;
  options: string[] | null;
  answer: string;
  explanation: string | null;
  source: string | null;
  ai_draft: boolean;
  due_at: string;
  interval_days: number;
  ease: number;
  reps: number;
  lapses: number;
  created_at: string;
}

export interface Settings {
  exam_date: string | null;
  daily_new_cards: number;
  rotation_order: Rotation[];
}

export type ProgressStatus = 'not_started' | 'reading' | 'revised';
