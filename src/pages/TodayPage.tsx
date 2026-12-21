import { Link } from 'react-router-dom';
import { useMemo } from 'react';
import { useData } from '../context';
import { useLoad } from '../hooks';
import { accuracyByRotation, dueCount, getCoverage, listDocuments } from '../lib/api';
import { buildPlan, daysUntil, weekFor } from '../lib/plan';
import { ROTATIONS } from '../lib/types';
import { Bar, ErrorNote, Head, StatusDot } from '../components/ui';
import { formatDate, plural } from '../format';

const PHASE_TEXT = {
  learn: 'First pass: read each topic, then make or answer its questions.',
  revise: 'Second pass: revise every topic and drill your weak areas.',
  mock: 'Mock phase: timed papers, long cases and OSCE stations.',
};

export function TodayPage() {
  const { topics, settings } = useData();
  const { data, error } = useLoad(async () => {
    const [counts, coverage, accuracy, docs] = await Promise.all([dueCount(), getCoverage(), accuracyByRotation(30), listDocuments()]);
    return { counts, coverage, accuracy, docs };
  }, []);

  const exam = settings.exam_date ? new Date(settings.exam_date + 'T00:00:00') : null;
  const plan = useMemo(() => (exam ? buildPlan(topics, exam, new Date(), settings.rotation_order) : null), [topics, settings, exam?.getTime()]);
  const week = plan ? weekFor(plan, new Date()) : null;
  const byId = Object.fromEntries(topics.map((t) => [t.id, t]));

  return (
    <>
      <Head
        eyebrow={new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
        title={exam ? `${daysUntil(exam)} days to go` : 'Today'}
        sub={exam ? `Exams on ${formatDate(exam)}` : undefined}
      />

      {!exam && (
        <div className="card stack" style={{ marginBottom: 16 }}>
          <strong>Set your exam date to get your 12-month plan.</strong>
          <Link className="btn primary" to="/settings">Set exam date</Link>
        </div>
      )}

      <div className="grid cols-2">
        <div className="card stack">
          <div className="stat-label">Questions due</div>
          <div className="stat">{data?.counts.due ?? '–'}</div>
          <div className="muted small">
            {data ? `${data.counts.fresh} new · ${data.counts.total} in your bank` : ' '}
          </div>
          <Link className="btn primary" to="/practice">Start practice</Link>
        </div>
        <div className="card stack">
          <div className="stat-label">Topics revised</div>
          <div className="stat">
            {data ? Object.values(data.coverage.progress).filter((s) => s === 'revised').length : '–'}
            <span className="muted" style={{ fontSize: 18 }}> / {topics.length}</span>
          </div>
          <Bar value={data ? Object.values(data.coverage.progress).filter((s) => s === 'revised').length / topics.length : 0} />
          <Link className="btn" to="/notes">Open notes</Link>
        </div>
      </div>

      {week && (
        <>
          <h2>
            This week · {week.phase === 'learn' ? 'Learning' : week.phase === 'revise' ? 'Revision' : 'Mocks'}
          </h2>
          <p className="muted small">{PHASE_TEXT[week.phase]}</p>
          <div className="stack">
            {week.topicIds.map((id) => (
              <Link key={id} to={`/topic/${id}`} className="list-item">
                <StatusDot status={data?.coverage.progress[id]} />
                <span style={{ flex: 1 }}>
                  <strong>{byId[id]?.name}</strong>
                  <div className="muted small">
                    {ROTATIONS.find((r) => r.id === byId[id]?.rotation)?.short} · {byId[id]?.area}
                  </div>
                </span>
                <span className="muted small">{plural(data?.coverage.notes[id] ?? 0, 'note')} · {data?.coverage.cards[id] ?? 0} Qs</span>
              </Link>
            ))}
            {week.phase === 'mock' && <div className="notice">Mock weeks: practise full papers and focus on your weakest rotation below.</div>}
          </div>
          <p><Link to="/plan" className="btn small">See the full plan</Link></p>
        </>
      )}

      <h2>Accuracy · last 30 days</h2>
      <div className="grid cols-4">
        {ROTATIONS.map((r) => {
          const a = data?.accuracy[r.id];
          return (
            <div key={r.id} className="card stack">
              <div className="stat-label">{r.short}</div>
              <div className="stat">{a && a.total ? `${Math.round((a.correct / a.total) * 100)}%` : '–'}</div>
              <div className="muted small">{a?.total ?? 0} answers</div>
            </div>
          );
        })}
      </div>

      {data && data.docs.length === 0 && (
        <div className="card stack" style={{ marginTop: 20 }}>
          <strong>Start by importing your notes</strong>
          <span className="muted">PDFs, Word documents, slides or a whole folder. Tayad files them under the right rotation and topic.</span>
          <Link className="btn primary" to="/import">Import notes</Link>
        </div>
      )}
      <ErrorNote error={error} />
    </>
  );
}
