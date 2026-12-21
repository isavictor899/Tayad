import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useData } from '../context';
import { practiceQueue, reviewCard, topicById, updateCard } from '../lib/api';
import { previewIntervals, type Grade } from '../lib/srs';
import { ROTATIONS, type CardRow, type Rotation } from '../lib/types';
import { ErrorNote, Head, Loading } from '../components/ui';

const GRADES: { g: Grade; label: string }[] = [
  { g: 0, label: 'Again' },
  { g: 1, label: 'Hard' },
  { g: 2, label: 'Good' },
  { g: 3, label: 'Easy' },
];

export function PracticePage() {
  const { topics, settings } = useData();
  const [params, setParams] = useSearchParams();
  const topicId = params.get('topic') ?? undefined;
  const rotation = (params.get('rotation') as Rotation | null) ?? undefined;
  const topic = topicById(topics, topicId);

  const [queue, setQueue] = useState<CardRow[] | null>(null);
  const [idx, setIdx] = useState(0);
  const [shown, setShown] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [tally, setTally] = useState({ right: 0, total: 0 });
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    setQueue(null);
    setIdx(0);
    setTally({ right: 0, total: 0 });
    practiceQueue({ topicId, rotation, newLimit: settings.daily_new_cards })
      .then((q) => setQueue(q.map((c) => (c.kind === 'mcq' && c.options ? { ...c, options: shuffle(c.options) } : c))))
      .catch(setError);
  }, [topicId, rotation, settings.daily_new_cards]);

  const card = queue?.[idx];
  const grade = async (g: Grade) => {
    if (!card || !queue) return;
    try {
      const updated = await reviewCard(card, g);
      setTally((t) => ({ right: t.right + (g >= 2 ? 1 : 0), total: t.total + 1 }));
      // "Again" comes back at the end of this session.
      setQueue(g === 0 ? [...queue, updated] : queue);
      setIdx(idx + 1);
      setShown(false);
      setPicked(null);
    } catch (e) {
      setError(e);
    }
  };

  const scope = topic ? topic.name : rotation ? ROTATIONS.find((r) => r.id === rotation)?.name : 'All rotations';
  return (
    <>
      <Head eyebrow="Practice" title={scope ?? 'Practice'} sub={queue ? `${Math.max(0, queue.length - idx)} left in this session` : undefined} />
      {!topic && (
        <div className="tabs" style={{ marginBottom: 16 }}>
          <button className={!rotation ? 'on' : ''} onClick={() => setParams({})}>All</button>
          {ROTATIONS.map((r) => (
            <button key={r.id} className={rotation === r.id ? 'on' : ''} onClick={() => setParams({ rotation: r.id })}>{r.short}</button>
          ))}
        </div>
      )}
      <ErrorNote error={error} />
      {!queue && !error && <Loading />}
      {queue && !card && (
        <div className="card stack">
          <strong>{tally.total ? `Session done: ${tally.right}/${tally.total} correct.` : 'Nothing due right now.'}</strong>
          <span className="muted">
            {queue.length === 0
              ? 'Add questions on a topic page, or use “Draft questions” on your notes.'
              : 'Come back tomorrow: spaced repetition will bring cards back just before you would forget them.'}
          </span>
          <Link className="btn" to="/notes">Go to notes</Link>
        </div>
      )}
      {card && (
        <div className="card flash">
          <div className="row muted small" style={{ justifyContent: 'space-between' }}>
            <span>{topicById(topics, card.topic_id)?.name ?? 'Unfiled'}</span>
            <span>{card.reps === 0 ? (card.lapses ? 'Relearning' : 'New') : `Review · every ${card.interval_days}d`}</span>
          </div>
          {card.ai_draft && <span className="badge-draft" style={{ alignSelf: 'flex-start' }}>AI draft · check against your notes</span>}
          <div className="prompt">{card.prompt}</div>

          {card.kind === 'mcq' && card.options ? (
            <div className="stack">
              {card.options.map((o, i) => (
                <button
                  key={o}
                  className={`option ${picked ? (o === card.answer ? 'right' : o === picked ? 'wrong' : '') : ''}`}
                  disabled={!!picked}
                  onClick={() => (setPicked(o), setShown(true))}
                >
                  {String.fromCharCode(65 + i)}. {o}
                </button>
              ))}
            </div>
          ) : (
            !shown && <button className="btn primary" onClick={() => setShown(true)}>Show answer</button>
          )}

          {shown && (
            <>
              {card.kind !== 'mcq' && <div style={{ fontSize: 18, whiteSpace: 'pre-wrap' }}><strong>Answer:</strong> {card.answer}</div>}
              {picked && <strong>{picked === card.answer ? 'Correct ✓' : `Not quite. Answer: ${card.answer}`}</strong>}
              {card.explanation && <div className="muted" style={{ whiteSpace: 'pre-wrap' }}>{card.explanation}</div>}
              {card.source && <div className="muted small">Source: {card.source}</div>}
              <div className="grades">
                {GRADES.map(({ g, label }) => (
                  <button key={g} className={`btn ${g === (picked && picked !== card.answer ? 0 : 2) ? 'primary' : ''}`} onClick={() => grade(g)}>
                    {label}
                    <small>{previewIntervals(card)[g]}</small>
                  </button>
                ))}
              </div>
              {card.ai_draft && (
                <button className="btn small" onClick={() => updateCard(card.id, { ai_draft: false }).then(() => setQueue(queue!.map((c) => (c.id === card.id ? { ...c, ai_draft: false } : c))))}>
                  I checked it: mark verified
                </button>
              )}
            </>
          )}
        </div>
      )}
    </>
  );
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
