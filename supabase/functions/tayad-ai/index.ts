// Tayad's free AI helper: reads scanned pages and drafts practice questions with Google Gemini's free tier.
// The Gemini key stays here as a secret (GEMINI_API_KEY); the app never sees it.
// Only signed-in Tayad users can call this (the platform checks their sign-in token before this code runs).

const MODELS = [Deno.env.get('GEMINI_MODEL') ?? 'gemini-flash-latest', 'gemini-flash-lite-latest'];
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

class Upstream extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function gemini(key: string, parts: unknown[], schema?: unknown): Promise<string> {
  let lastError: Upstream | null = null;
  for (const model of [...new Set(MODELS)]) {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: {
          temperature: 0.2,
          ...(schema ? { responseMimeType: 'application/json', responseSchema: schema } : {}),
        },
      }),
    });
    if (res.ok) {
      const data = await res.json();
      return (data.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? '').join('');
    }
    const detail = await res.text();
    lastError = new Upstream(`Gemini ${model}: ${res.status} ${detail.slice(0, 300)}`, res.status);
    // Model retired or renamed, or this model's free quota is used up: try the next one.
    if (res.status !== 404 && res.status !== 429) break;
  }
  throw lastError ?? new Upstream('Gemini failed', 502);
}

const CARD_SCHEMA = {
  type: 'OBJECT',
  properties: {
    cards: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          kind: { type: 'STRING', enum: ['mcq', 'saq', 'flash'] },
          prompt: { type: 'STRING' },
          options: { type: 'ARRAY', items: { type: 'STRING' } },
          answer: { type: 'STRING' },
          explanation: { type: 'STRING' },
        },
        required: ['kind', 'prompt', 'answer'],
      },
    },
  },
  required: ['cards'],
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);

  const key = Deno.env.get('GEMINI_API_KEY');
  if (!key) return json({ error: 'The free AI helper is not set up yet (no GEMINI_API_KEY secret).', setup: true }, 503);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Send JSON' }, 400);
  }

  try {
    switch (body.action) {
      case 'ping':
        return json({ ok: true });

      case 'ocr': {
        const image = String(body.image ?? '');
        const mime = String(body.mime ?? 'image/jpeg');
        if (!image || image.length > 7_000_000) return json({ error: 'Image missing or larger than about 5 MB' }, 400);
        const text = await gemini(key, [
          { inline_data: { mime_type: mime, data: image } },
          {
            text:
              'Transcribe all the text on this page exactly as written, keeping headings, numbering, question letters and tables (as Markdown). ' +
              'Do not add, correct or explain anything. If a word is unreadable write [?]. Output only the transcription.',
          },
        ]);
        return json({ text: text.trim() });
      }

      case 'cards': {
        const text = String(body.text ?? '').slice(0, 20000);
        const topic = String(body.topic ?? '').slice(0, 200);
        if (text.trim().length < 80) return json({ cards: [] });
        const raw = await gemini(
          key,
          [
            {
              text:
                `You write exam practice questions for a final-year clinical medicine student in Kenya. Topic: ${topic}.\n` +
                'Use ONLY facts stated in the notes below; never add outside facts, doses or numbers that are not in the notes. ' +
                'Write 5 to 8 questions: mostly single-best-answer MCQs (exactly 4 options, the answer copied word for word from one option), ' +
                'plus 1 or 2 short-answer questions (kind "saq") such as "List the causes of..." or "Outline the management of...". ' +
                'Each explanation says briefly why, quoting the notes. Skip anything ambiguous.\n\nNOTES:\n' +
                text,
            },
          ],
          CARD_SCHEMA,
        );
        const parsed = JSON.parse(raw) as { cards?: Array<Record<string, unknown>> };
        const source = String(body.source ?? '').slice(0, 200);
        const cards = (parsed.cards ?? [])
          .map((c) => ({
            kind: c.kind === 'mcq' || c.kind === 'saq' ? c.kind : 'flash',
            prompt: String(c.prompt ?? '').trim(),
            options: Array.isArray(c.options) ? c.options.map(String).slice(0, 6) : undefined,
            answer: String(c.answer ?? '').trim(),
            explanation: c.explanation ? String(c.explanation) : undefined,
            source,
          }))
          // An MCQ is only usable if its answer is one of the options.
          .map((c) => (c.kind === 'mcq' && !(c.options?.length && c.options.includes(c.answer)) ? { ...c, kind: 'saq' as const, options: undefined } : c))
          .filter((c) => c.prompt && c.answer)
          .slice(0, 10);
        return json({ cards });
      }

      default:
        return json({ error: 'Unknown action' }, 400);
    }
  } catch (e) {
    const status = e instanceof Upstream && e.status === 429 ? 429 : 502;
    return json({ error: status === 429 ? 'Free AI limit reached for now; try again in a minute.' : String((e as Error).message ?? e) }, status);
  }
});
