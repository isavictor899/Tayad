import { supabase } from './supabase';
import { schedule, type Grade } from './srs';
import syllabus from '../data/syllabus.json';
import type { CardKind, CardRow, DocKind, DocumentRow, ProgressStatus, Rotation, SectionRow, Settings, Topic } from './types';

function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

// ---------- topics (the syllabus) ----------
let topicsCache: Topic[] | null = null;
export async function getTopics(): Promise<Topic[]> {
  if (topicsCache) return topicsCache;
  const res = await supabase.from('tayad_topics').select('*').order('position');
  topicsCache = res.error || !res.data?.length ? (syllabus as Topic[]) : (res.data as Topic[]);
  return topicsCache;
}
export const topicById = (topics: Topic[], id: string | null | undefined) => topics.find((t) => t.id === id) ?? null;

// ---------- settings ----------
export const DEFAULT_SETTINGS: Settings = { exam_date: null, daily_new_cards: 20, rotation_order: ['imed', 'paeds', 'rh', 'surg'] };

export async function getSettings(): Promise<Settings> {
  const data = check(await supabase.from('tayad_settings').select('exam_date, daily_new_cards, rotation_order').maybeSingle());
  return (data as Settings | null) ?? DEFAULT_SETTINGS;
}
export async function saveSettings(s: Partial<Settings>) {
  const { data: u } = await supabase.auth.getUser();
  check(await supabase.from('tayad_settings').upsert({ user_id: u.user!.id, ...s, updated_at: new Date().toISOString() }));
}

// ---------- documents & sections ----------
export async function listDocuments(): Promise<DocumentRow[]> {
  return check(await supabase.from('tayad_documents').select('*').order('created_at', { ascending: false })) as DocumentRow[];
}
export async function getDocument(id: string): Promise<DocumentRow | null> {
  return check(await supabase.from('tayad_documents').select('*').eq('id', id).maybeSingle()) as DocumentRow | null;
}
export async function findDocumentByHash(hash: string): Promise<DocumentRow | null> {
  return check(await supabase.from('tayad_documents').select('*').eq('hash', hash).maybeSingle()) as DocumentRow | null;
}
export async function insertDocument(row: Partial<DocumentRow>): Promise<string> {
  const data = check(await supabase.from('tayad_documents').insert(row).select('id').single()) as { id: string };
  return data.id;
}
export async function updateDocument(id: string, patch: Partial<DocumentRow>) {
  check(await supabase.from('tayad_documents').update(patch).eq('id', id));
}
export async function deleteDocument(id: string) {
  check(await supabase.from('tayad_documents').delete().eq('id', id));
}

export interface NewSection {
  document_id: string;
  topic_id: string | null;
  position: number;
  heading: string | null;
  page_from?: number | null;
  page_to?: number | null;
  content_html: string;
  content_text: string;
  ai_draft?: boolean;
  verified?: boolean;
}
export async function insertSections(rows: NewSection[]) {
  for (let i = 0; i < rows.length; i += 50) check(await supabase.from('tayad_sections').insert(rows.slice(i, i + 50)));
}
export async function deleteSectionsOf(documentId: string) {
  check(await supabase.from('tayad_sections').delete().eq('document_id', documentId));
}

const SECTION_COLS = 'id, document_id, topic_id, position, heading, page_from, page_to, content_html, content_text, ai_draft, verified, starred, updated_at';
export async function sectionsForTopic(topicId: string): Promise<SectionRow[]> {
  return check(await supabase.from('tayad_sections').select(SECTION_COLS).eq('topic_id', topicId).order('document_id').order('position')) as SectionRow[];
}
export async function sectionsForDocument(docId: string): Promise<SectionRow[]> {
  return check(await supabase.from('tayad_sections').select(SECTION_COLS).eq('document_id', docId).order('position')) as SectionRow[];
}
export async function getSection(id: string): Promise<SectionRow | null> {
  return check(await supabase.from('tayad_sections').select(SECTION_COLS).eq('id', id).maybeSingle()) as SectionRow | null;
}
export async function updateSection(id: string, patch: Partial<SectionRow>) {
  check(await supabase.from('tayad_sections').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id));
}
export async function deleteSection(id: string) {
  check(await supabase.from('tayad_sections').delete().eq('id', id));
}
export async function documentTitles(ids: string[]): Promise<Record<string, DocumentRow>> {
  if (!ids.length) return {};
  const rows = check(await supabase.from('tayad_documents').select('*').in('id', [...new Set(ids)])) as DocumentRow[];
  return Object.fromEntries(rows.map((r) => [r.id, r]));
}

/** Your own written notes live in one "My notes" document. */
export async function ownNotesDocument(): Promise<string> {
  const existing = check(await supabase.from('tayad_documents').select('id').eq('kind', 'own_note').limit(1)) as { id: string }[];
  if (existing[0]) return existing[0].id;
  return insertDocument({ title: 'My notes', file_type: 'note', kind: 'own_note' as DocKind, status: 'ready' });
}

export async function unfiledCount(): Promise<number> {
  const { count } = await supabase.from('tayad_sections').select('id', { count: 'exact', head: true }).is('topic_id', null);
  return count ?? 0;
}

// ---------- search ----------
export interface SearchHit {
  id: string;
  document_id: string;
  topic_id: string | null;
  heading: string | null;
  page_from: number | null;
  snippet: string;
}
export async function search(q: string): Promise<SearchHit[]> {
  return check(await supabase.rpc('tayad_search', { q })) as SearchHit[];
}

// ---------- coverage & progress ----------
export interface Coverage {
  notes: Record<string, number>;
  cards: Record<string, number>;
  progress: Record<string, ProgressStatus>;
}
export async function getCoverage(): Promise<Coverage> {
  const [sec, cards, prog] = await Promise.all([
    supabase.from('tayad_sections').select('topic_id').not('topic_id', 'is', null),
    supabase.from('tayad_cards').select('topic_id').not('topic_id', 'is', null),
    supabase.from('tayad_topic_progress').select('topic_id, status'),
  ]);
  const tally = (rows: { topic_id: string }[] | null) =>
    (rows ?? []).reduce<Record<string, number>>((m, r) => ((m[r.topic_id] = (m[r.topic_id] ?? 0) + 1), m), {});
  return {
    notes: tally(check(sec) as { topic_id: string }[]),
    cards: tally(check(cards) as { topic_id: string }[]),
    progress: Object.fromEntries((check(prog) as { topic_id: string; status: ProgressStatus }[]).map((p) => [p.topic_id, p.status])),
  };
}
export async function setProgress(topicId: string, status: ProgressStatus) {
  const { data: u } = await supabase.auth.getUser();
  const row: Record<string, unknown> = { user_id: u.user!.id, topic_id: topicId, status };
  if (status === 'revised') row.last_revised_at = new Date().toISOString();
  check(await supabase.from('tayad_topic_progress').upsert(row));
}

// ---------- cards ----------
export interface NewCard {
  topic_id: string | null;
  section_id?: string | null;
  kind: CardKind;
  prompt: string;
  options?: string[] | null;
  answer: string;
  explanation?: string | null;
  source?: string | null;
  ai_draft?: boolean;
}
export async function createCards(cards: NewCard[]) {
  if (cards.length) check(await supabase.from('tayad_cards').insert(cards));
}
export async function updateCard(id: string, patch: Partial<CardRow>) {
  check(await supabase.from('tayad_cards').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id));
}
export async function deleteCard(id: string) {
  check(await supabase.from('tayad_cards').delete().eq('id', id));
}
export async function cardsForTopic(topicId: string): Promise<CardRow[]> {
  return check(await supabase.from('tayad_cards').select('*').eq('topic_id', topicId).order('created_at')) as CardRow[];
}

/** Due reviews first (oldest first), then new cards up to the daily limit. */
export async function practiceQueue(opts: { topicId?: string; rotation?: Rotation; newLimit: number }): Promise<CardRow[]> {
  const now = new Date().toISOString();
  let due = supabase.from('tayad_cards').select('*').lte('due_at', now).gt('reps', 0).order('due_at').limit(200);
  let fresh = supabase.from('tayad_cards').select('*').eq('reps', 0).eq('lapses', 0).order('created_at').limit(opts.newLimit);
  if (opts.topicId) {
    due = due.eq('topic_id', opts.topicId);
    fresh = fresh.eq('topic_id', opts.topicId);
  } else if (opts.rotation) {
    due = due.like('topic_id', `${opts.rotation}-%`);
    fresh = fresh.like('topic_id', `${opts.rotation}-%`);
  }
  // Lapsed cards (reps reset to 0) are due again too.
  let lapsed = supabase.from('tayad_cards').select('*').eq('reps', 0).gt('lapses', 0).lte('due_at', now).limit(100);
  if (opts.topicId) lapsed = lapsed.eq('topic_id', opts.topicId);
  else if (opts.rotation) lapsed = lapsed.like('topic_id', `${opts.rotation}-%`);
  const [a, b, c] = await Promise.all([due, lapsed, fresh]);
  const seen = new Set<string>();
  return [...(check(a) as CardRow[]), ...(check(b) as CardRow[]), ...(check(c) as CardRow[])].filter((card) => !seen.has(card.id) && !!seen.add(card.id));
}

export async function dueCount(): Promise<{ due: number; fresh: number; total: number }> {
  const now = new Date().toISOString();
  const [d, f, t] = await Promise.all([
    supabase.from('tayad_cards').select('id', { count: 'exact', head: true }).lte('due_at', now).or('reps.gt.0,lapses.gt.0'),
    supabase.from('tayad_cards').select('id', { count: 'exact', head: true }).eq('reps', 0).eq('lapses', 0),
    supabase.from('tayad_cards').select('id', { count: 'exact', head: true }),
  ]);
  return { due: d.count ?? 0, fresh: f.count ?? 0, total: t.count ?? 0 };
}

export async function reviewCard(card: CardRow, grade: Grade): Promise<CardRow> {
  const next = schedule(card, grade);
  check(await supabase.from('tayad_cards').update({ ...next, updated_at: new Date().toISOString() }).eq('id', card.id));
  check(await supabase.from('tayad_reviews').insert({ card_id: card.id, grade }));
  return { ...card, ...next };
}

/** Accuracy per rotation over recent reviews (Good/Easy count as correct). */
export async function accuracyByRotation(days = 30): Promise<Record<string, { correct: number; total: number }>> {
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const rows = check(
    await supabase.from('tayad_reviews').select('grade, tayad_cards(topic_id)').gte('reviewed_at', since).limit(5000),
  ) as unknown as { grade: number; tayad_cards: { topic_id: string | null } | null }[];
  const out: Record<string, { correct: number; total: number }> = {};
  for (const r of rows) {
    const rot = r.tayad_cards?.topic_id?.split('-')[0] ?? 'other';
    out[rot] ??= { correct: 0, total: 0 };
    out[rot].total++;
    if (r.grade >= 2) out[rot].correct++;
  }
  return out;
}
