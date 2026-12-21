import { supabase } from './supabase';
export type CardKind = 'flash' | 'mcq' | 'saq';

/** Free Gemini via a Supabase Edge Function that keeps the API key secret. Optional: the app works without it. */
export interface DraftCard {
  kind: CardKind;
  prompt: string;
  options?: string[];
  answer: string;
  explanation?: string;
  source?: string;
}

export class AiNotSetUp extends Error {}

let last = 0;
const MIN_GAP_MS = 4500; // free tier allows a handful of requests per minute

async function call<T>(body: Record<string, unknown>, tries = 3): Promise<T> {
  const wait = last + MIN_GAP_MS - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  last = Date.now();
  const { data, error } = await supabase.functions.invoke('tayad-ai', { body });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    const status = ctx?.status;
    let detail: { error?: string; setup?: boolean } = {};
    try {
      detail = (await ctx?.json()) ?? {};
    } catch {
      /* not json */
    }
    if (status === 503 && detail.setup) throw new AiNotSetUp(detail.error ?? 'AI is not set up yet');
    if (status === 429 && tries > 1) {
      await new Promise((r) => setTimeout(r, 30_000));
      return call(body, tries - 1);
    }
    throw new Error(detail.error ?? error.message);
  }
  return data as T;
}

let available: Promise<boolean> | null = null;
export function aiAvailable(): Promise<boolean> {
  available ??= call<{ ok: boolean }>({ action: 'ping' })
    .then((r) => !!r.ok)
    .catch(() => false);
  return available;
}
export const resetAiCheck = () => {
  available = null;
};

export async function ocrImage(base64: string, mime: string): Promise<string> {
  const r = await call<{ text: string }>({ action: 'ocr', image: base64, mime });
  return r.text;
}

export async function draftCards(text: string, topic: string, source: string): Promise<DraftCard[]> {
  const r = await call<{ cards: DraftCard[] }>({ action: 'cards', text: text.slice(0, 20000), topic, source });
  return r.cards ?? [];
}
