import { plural } from '../format';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useData } from '../context';
import { useLoad } from '../hooks';
import { getCoverage, unfiledCount } from '../lib/api';
import { ROTATIONS, type Rotation } from '../lib/types';
import { Bar, ErrorNote, Head, StatusDot } from '../components/ui';

export function NotesPage() {
  const { topics } = useData();
  const [rot, setRot] = useState<Rotation>(() => (sessionStorage.getItem('tayad-rot') as Rotation) || 'imed');
  const { data, error } = useLoad(async () => ({ coverage: await getCoverage(), unfiled: await unfiledCount() }), []);
  const pick = (r: Rotation) => {
    setRot(r);
    sessionStorage.setItem('tayad-rot', r);
  };

  const list = topics.filter((t) => t.rotation === rot);
  const areas = [...new Set(list.map((t) => t.area))];
  const withNotes = list.filter((t) => data?.coverage.notes[t.id]).length;
  const info = ROTATIONS.find((r) => r.id === rot)!;

  return (
    <>
      <Head eyebrow="Syllabus" title="Notes" sub="Every topic for your final clinical exams, with your notes filed under it." />
      <div className="tabs" style={{ marginBottom: 18 }}>
        {ROTATIONS.map((r) => (
          <button key={r.id} className={r.id === rot ? 'on' : ''} onClick={() => pick(r.id)}>
            {r.short}
          </button>
        ))}
      </div>
      <div className="card stack" style={{ marginBottom: 18 }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <strong>{info.name}</strong>
          <span className="muted small">{withNotes} of {list.length} topics have notes</span>
        </div>
        <Bar value={list.length ? withNotes / list.length : 0} />
        {info.note && <span className="muted small">{info.note}</span>}
      </div>
      {data && data.unfiled > 0 && (
        <Link to="/documents?unfiled=1" className="list-item" style={{ marginBottom: 18 }}>
          <span style={{ flex: 1 }}>
            <strong>{data.unfiled} unfiled sections</strong>
            <div className="muted small">Notes Tayad couldn't match to a topic. Tap to file them.</div>
          </span>
          <span>→</span>
        </Link>
      )}
      {areas.map((area) => (
        <section key={area}>
          <h2>{area}</h2>
          <div className="stack">
            {list
              .filter((t) => t.area === area)
              .map((t) => (
                <Link key={t.id} to={`/topic/${t.id}`} className="list-item">
                  <StatusDot status={data?.coverage.progress[t.id]} />
                  <span style={{ flex: 1 }}>{t.name}</span>
                  <span className="muted small">
                    {plural(data?.coverage.notes[t.id] ?? 0, 'note')} · {data?.coverage.cards[t.id] ?? 0} Qs
                  </span>
                </Link>
              ))}
          </div>
        </section>
      ))}
      <p style={{ marginTop: 26 }}>
        <Link to="/documents" className="btn">All imported documents</Link>
      </p>
      <ErrorNote error={error} />
    </>
  );
}
