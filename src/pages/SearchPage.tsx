import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useData } from '../context';
import { search, type SearchHit, documentTitles, topicById } from '../lib/api';
import type { DocumentRow } from '../lib/types';
import { ErrorNote, Head, Snippet } from '../components/ui';
import { pages, plural } from '../format';

export function SearchPage() {
  const { topics } = useData();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [docs, setDocs] = useState<Record<string, DocumentRow>>({});
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    const query = params.get('q');
    if (!query) return;
    search(query)
      .then(async (h) => {
        setHits(h);
        setDocs(await documentTitles(h.map((x) => x.document_id)));
        setError(null);
      })
      .catch(setError);
  }, [params]);

  return (
    <>
      <Head eyebrow="Search" title="Find anything" sub='Search all your notes. Try "eclampsia magnesium" or "neonatal jaundice".' />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (q.trim()) setParams({ q: q.trim() });
        }}
        className="row"
      >
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search notes…" autoFocus style={{ flex: 1 }} />
        <button className="btn primary">Search</button>
      </form>
      <ErrorNote error={error} />
      {hits && (
        <>
          <p className="muted small">{plural(hits.length, 'result')}</p>
          <div className="stack">
            {hits.map((h) => {
              const t = topicById(topics, h.topic_id);
              const to = h.topic_id ? `/topic/${h.topic_id}#${h.id}` : `/doc/${h.document_id}`;
              return (
                <Link key={h.id} to={to} className="list-item" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                  <strong>{h.heading ?? docs[h.document_id]?.title ?? 'Untitled'}</strong>
                  <span className="muted small">
                    {t ? `${t.name} · ` : 'Unfiled · '}
                    {docs[h.document_id]?.title} {pages(h.page_from, null)}
                  </span>
                  <span style={{ lineHeight: 1.6 }}>
                    <Snippet html={h.snippet} />
                  </span>
                </Link>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}
