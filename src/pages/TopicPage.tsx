import { useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import DOMPurify from 'dompurify';
import { useData } from '../context';
import { useLoad } from '../hooks';
import {
  cardsForTopic,
  createCards,
  deleteCard,
  deleteSection,
  documentTitles,
  getCoverage,
  insertSections,
  ownNotesDocument,
  sectionsForTopic,
  setProgress,
  topicById,
  updateCard,
  updateSection,
} from '../lib/api';
import { AiNotSetUp, draftCards } from '../lib/ai';
import { extractText } from '../lib/extract/text';
import { escapeHtml, htmlToText } from '../lib/html';
import type { CardKind, CardRow, DocumentRow, ProgressStatus, SectionRow, Topic } from '../lib/types';
import { ROTATIONS } from '../lib/types';
import { ErrorNote, Head, Loading, SafeHtml, TopicSelect } from '../components/ui';
import { pages } from '../format';

export function TopicPage() {
  const { id = '' } = useParams();
  const { topics } = useData();
  const topic = topicById(topics, id);
  const { data, error, loading, reload } = useLoad(async () => {
    const [sections, cards, coverage] = await Promise.all([sectionsForTopic(id), cardsForTopic(id), getCoverage()]);
    const docs = await documentTitles(sections.map((s) => s.document_id));
    return { sections, cards, docs, status: coverage.progress[id] ?? ('not_started' as ProgressStatus) };
  }, [id]);
  const [writing, setWriting] = useState(false);

  if (!topic) return <p className="muted">Topic not found.</p>;
  const rot = ROTATIONS.find((r) => r.id === topic.rotation)!;

  const mark = async (s: ProgressStatus) => {
    await setProgress(topic.id, s);
    reload();
  };

  return (
    <>
      <Head eyebrow={`${rot.short} · ${topic.area}`} title={topic.name}>
        {(['not_started', 'reading', 'revised'] as ProgressStatus[]).map((s) => (
          <button key={s} className={`chip ${data?.status === s ? 'on' : ''}`} onClick={() => mark(s)} style={{ cursor: 'pointer' }}>
            {s === 'not_started' ? 'Not started' : s === 'reading' ? 'Reading' : 'Revised ✓'}
          </button>
        ))}
        <Link className="btn small primary" to={`/practice?topic=${topic.id}`}>
          Practise {data ? `(${data.cards.length})` : ''}
        </Link>
      </Head>

      {topic.kind === 'osce' && (
        <div className="notice" style={{ marginBottom: 16 }}>
          OSCE station: note the examiner's checklist steps (introduce yourself, consent, hand hygiene, each step, summary) and make questions from each one.
        </div>
      )}

      {loading && !data && <Loading />}
      <ErrorNote error={error} />

      {data && (
        <>
          <h2>Notes</h2>
          {data.sections.length === 0 && !writing && (
            <div className="notice">
              No notes here yet. <Link to="/import">Import notes</Link>, move a section here from a document, or write your own.
            </div>
          )}
          {data.sections.map((s) => (
            <SectionView key={s.id} section={s} doc={data.docs[s.document_id]} topics={topics} topic={topic} onChanged={reload} />
          ))}
          {writing ? (
            <OwnNoteEditor topic={topic} onDone={() => (setWriting(false), reload())} />
          ) : (
            <button className="btn" style={{ marginTop: 14 }} onClick={() => setWriting(true)}>
              ✎ Write your own note
            </button>
          )}

          <h2>Questions ({data.cards.length})</h2>
          <CardList cards={data.cards} onChanged={reload} />
          <CardEditor topic={topic} onSaved={reload} />
        </>
      )}
    </>
  );
}

function SectionView({
  section: s,
  doc,
  topics,
  topic,
  onChanged,
}: {
  section: SectionRow;
  doc?: DocumentRow;
  topics: Topic[];
  topic: Topic;
  onChanged: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const ref = useRef<HTMLDivElement>(null);

  const save = async () => {
    const html = DOMPurify.sanitize(ref.current?.innerHTML ?? '');
    await updateSection(s.id, { content_html: html, content_text: htmlToText(html) });
    setEditing(false);
    onChanged();
  };
  const aiQuestions = async () => {
    setBusy('Drafting questions… (free AI can take a minute)');
    setErr(null);
    try {
      const source = [doc?.title, pages(s.page_from, s.page_to)].filter(Boolean).join(', ');
      const cards = await draftCards(s.content_text, `${topic.name} (${topic.area})`, source);
      await createCards(cards.map((c) => ({ ...c, topic_id: topic.id, section_id: s.id, ai_draft: true, source: c.source || source })));
      onChanged();
    } catch (e) {
      setErr(e instanceof AiNotSetUp ? new Error('The free AI helper is not set up yet. See Settings.') : e);
    } finally {
      setBusy(null);
    }
  };

  return (
    <article className="section" id={s.id}>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          {s.heading && <h3 style={{ margin: '0 0 4px', fontSize: 19 }}>{s.heading}</h3>}
          <div className="muted small">
            {doc ? <Link to={`/doc/${doc.id}`}>{doc.title}</Link> : 'Source'} {pages(s.page_from, s.page_to)}
            {s.ai_draft && !s.verified && <span className="badge-draft" style={{ marginLeft: 8 }}>AI draft · verify</span>}
          </div>
        </div>
        <button className="btn small" onClick={() => updateSection(s.id, { starred: !s.starred }).then(onChanged)} title="Bookmark">
          {s.starred ? '★' : '☆'}
        </button>
      </div>
      <div style={{ marginTop: 10 }}>
        {editing ? (
          <div ref={ref} className="reader" contentEditable suppressContentEditableWarning dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(s.content_html) }} />
        ) : (
          <SafeHtml html={s.content_html} />
        )}
      </div>
      <div className="row" style={{ marginTop: 12 }}>
        {editing ? (
          <>
            <button className="btn small primary" onClick={save}>Save</button>
            <button className="btn small" onClick={() => setEditing(false)}>Cancel</button>
          </>
        ) : (
          <>
            <button className="btn small" onClick={() => setEditing(true)}>Edit</button>
            <button className="btn small" onClick={aiQuestions} disabled={!!busy}>✦ Draft questions</button>
            {s.ai_draft && !s.verified && (
              <button className="btn small" onClick={() => updateSection(s.id, { verified: true }).then(onChanged)}>Mark verified</button>
            )}
            <span style={{ minWidth: 220, flex: 1 }}>
              <TopicSelect topics={topics} value={s.topic_id} onChange={(id) => updateSection(s.id, { topic_id: id }).then(onChanged)} />
            </span>
            {doc?.kind === 'own_note' && (
              <button className="btn small" onClick={() => confirm('Delete this note?') && deleteSection(s.id).then(onChanged)}>Delete</button>
            )}
          </>
        )}
      </div>
      {busy && <p className="muted small">{busy}</p>}
      <ErrorNote error={err} />
    </article>
  );
}

function OwnNoteEditor({ topic, onDone }: { topic: Topic; onDone: () => void }) {
  const [heading, setHeading] = useState(topic.name);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const docId = await ownNotesDocument();
    const ex = extractText(body, heading);
    const html = ex.sections.map((s) => (s.heading && s.heading !== heading ? `<h3>${escapeHtml(s.heading)}</h3>` : '') + s.html).join('\n');
    await insertSections([
      { document_id: docId, topic_id: topic.id, position: Date.now() % 1e9, heading, content_html: html, content_text: htmlToText(html) },
    ]);
    onDone();
  };
  return (
    <div className="card stack" style={{ marginTop: 14 }}>
      <label className="field">
        Heading
        <input type="text" value={heading} onChange={(e) => setHeading(e.target.value)} />
      </label>
      <label className="field">
        Note (use “## Subheading” lines for sections)
        <textarea rows={10} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Definition, causes, clinical features, investigations, management…" />
      </label>
      <div className="row">
        <button className="btn primary" disabled={busy || !body.trim()} onClick={save}>Save note</button>
        <button className="btn" onClick={onDone}>Cancel</button>
      </div>
    </div>
  );
}

function CardList({ cards, onChanged }: { cards: CardRow[]; onChanged: () => void }) {
  if (!cards.length) return <div className="notice">No questions yet. Add one below, or use “Draft questions” on a note.</div>;
  return (
    <div className="stack">
      {cards.map((c) => (
        <details key={c.id} className="card">
          <summary style={{ cursor: 'pointer', fontWeight: 600 }}>
            {c.ai_draft && <span className="badge-draft" style={{ marginRight: 8 }}>Draft</span>}
            {c.prompt}
          </summary>
          <div className="stack" style={{ marginTop: 10 }}>
            {c.options && (
              <ol type="A" style={{ margin: 0 }}>
                {c.options.map((o) => (
                  <li key={o} style={{ fontWeight: o === c.answer ? 700 : 400 }}>{o}</li>
                ))}
              </ol>
            )}
            <div><strong>Answer:</strong> {c.answer}</div>
            {c.explanation && <div className="muted">{c.explanation}</div>}
            {c.source && <div className="muted small">Source: {c.source}</div>}
            <div className="row">
              {c.ai_draft && <button className="btn small" onClick={() => updateCard(c.id, { ai_draft: false }).then(onChanged)}>Mark verified</button>}
              <button className="btn small" onClick={() => confirm('Delete this question?') && deleteCard(c.id).then(onChanged)}>Delete</button>
            </div>
          </div>
        </details>
      ))}
    </div>
  );
}

function CardEditor({ topic, onSaved }: { topic: Topic; onSaved: () => void }) {
  const [kind, setKind] = useState<CardKind>('flash');
  const [prompt, setPrompt] = useState('');
  const [answer, setAnswer] = useState('');
  const [options, setOptions] = useState('');
  const [correct, setCorrect] = useState(0);
  const [explanation, setExplanation] = useState('');
  const opts = options.split('\n').map((o) => o.trim()).filter(Boolean);

  const save = async () => {
    await createCards([
      {
        topic_id: topic.id,
        kind,
        prompt: prompt.trim(),
        options: kind === 'mcq' ? opts : null,
        answer: kind === 'mcq' ? opts[correct] : answer.trim(),
        explanation: explanation.trim() || null,
      },
    ]);
    setPrompt('');
    setAnswer('');
    setOptions('');
    setExplanation('');
    setCorrect(0);
    onSaved();
  };
  const valid = prompt.trim() && (kind === 'mcq' ? opts.length >= 2 && opts[correct] : answer.trim());

  return (
    <details className="card" style={{ marginTop: 14 }}>
      <summary style={{ cursor: 'pointer', fontWeight: 700 }}>+ Add a question</summary>
      <div className="stack" style={{ marginTop: 12 }}>
        <div className="tabs">
          {(['flash', 'mcq', 'saq'] as CardKind[]).map((k) => (
            <button key={k} className={k === kind ? 'on' : ''} onClick={() => setKind(k)}>
              {k === 'flash' ? 'Flashcard' : k === 'mcq' ? 'Multiple choice' : 'Short answer'}
            </button>
          ))}
        </div>
        <label className="field">
          Question
          <textarea rows={3} value={prompt} onChange={(e) => setPrompt(e.target.value)} />
        </label>
        {kind === 'mcq' ? (
          <>
            <label className="field">
              Options (one per line)
              <textarea rows={5} value={options} onChange={(e) => setOptions(e.target.value)} />
            </label>
            {opts.length >= 2 && (
              <label className="field">
                Correct option
                <select value={correct} onChange={(e) => setCorrect(Number(e.target.value))}>
                  {opts.map((o, i) => (
                    <option key={i} value={i}>{String.fromCharCode(65 + i)}. {o}</option>
                  ))}
                </select>
              </label>
            )}
          </>
        ) : (
          <label className="field">
            Answer
            <textarea rows={3} value={answer} onChange={(e) => setAnswer(e.target.value)} />
          </label>
        )}
        <label className="field">
          Explanation (optional)
          <textarea rows={2} value={explanation} onChange={(e) => setExplanation(e.target.value)} />
        </label>
        <button className="btn primary" disabled={!valid} onClick={save}>Save question</button>
      </div>
    </details>
  );
}
