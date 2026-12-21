import { Link } from 'react-router-dom';
import { useMemo } from 'react';
import { useData } from '../context';
import { useLoad } from '../hooks';
import { getCoverage } from '../lib/api';
import { buildPlan, weekFor } from '../lib/plan';
import { Head, StatusDot } from '../components/ui';
import { formatDate, formatShort } from '../format';

const PHASE = { learn: 'Learning', revise: 'Revision', mock: 'Mock exams' };

export function PlanPage() {
  const { topics, settings } = useData();
  const { data } = useLoad(getCoverage, []);
  const exam = settings.exam_date ? new Date(settings.exam_date + 'T00:00:00') : null;
  const plan = useMemo(() => (exam ? buildPlan(topics, exam, new Date(), settings.rotation_order) : null), [topics, settings, exam?.getTime()]);
  const byId = Object.fromEntries(topics.map((t) => [t.id, t]));

  if (!exam || !plan) {
    return (
      <>
        <Head eyebrow="Plan" title="Your 12-month plan" sub="Set your exam date first." />
        <Link className="btn primary" to="/settings">Set exam date</Link>
      </>
    );
  }
  const current = weekFor(plan, new Date());
  return (
    <>
      <Head
        eyebrow={`Until ${formatDate(exam)}`}
        title="Your plan"
        sub={`Learning until ${formatShort(plan.learnEnd)} · revision until ${formatShort(plan.reviseEnd)} · then mocks. Rotation order: ${settings.rotation_order.join(' → ').toUpperCase()} (change in Settings).`}
      />
      {(['learn', 'revise', 'mock'] as const).map((phase) => (
        <section key={phase}>
          <h2>{PHASE[phase]}</h2>
          {plan.weeks
            .filter((w) => w.phase === phase)
            .map((w) => {
              const done = w.topicIds.filter((id) => data?.[`progress`][id] === 'revised').length;
              return (
                <div key={w.index} className={`week ${current?.index === w.index ? 'now' : ''}`}>
                  <div className="row" style={{ justifyContent: 'space-between' }}>
                    <strong>
                      Week {w.index + 1} · {formatShort(w.start)} – {formatShort(w.end)}
                    </strong>
                    {w.topicIds.length > 0 && <span className="muted small">{done}/{w.topicIds.length} revised</span>}
                  </div>
                  <div className="row" style={{ marginTop: 6, gap: 6 }}>
                    {w.topicIds.map((id) => (
                      <Link key={id} to={`/topic/${id}`} className="chip" style={{ textDecoration: 'none' }}>
                        <StatusDot status={data?.progress[id]} /> {byId[id]?.name}
                      </Link>
                    ))}
                    {phase === 'mock' && <span className="muted small">Timed papers, long cases and OSCE stations.</span>}
                  </div>
                </div>
              );
            })}
        </section>
      ))}
    </>
  );
}
