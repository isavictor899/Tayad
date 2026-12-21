import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useData } from '../context';
import { useLoad } from '../hooks';
import { deleteDocument, getDocument, listDocuments, sectionsForDocument, updateDocument, updateSection } from '../lib/api';
import { supabase } from '../lib/supabase';
import { ROTATIONS, rotationName, type DocKind, type Rotation, type SectionRow } from '../lib/types';
import { ErrorNote, Head, Loading, SafeHtml, TopicSelect } from '../components/ui';
import { formatDate, pages } from '../format';

const KINDS: Record<DocKind, string> = {
  notes: 'Notes',
  book: 'Book',
  clerkship: 'Clerkship',
  past_paper: 'Past paper',
  own_note: 'My notes',
};

export function DocumentsPage() {
  const [params] = useSearchParams();
  const unfiledOnly = params.get('unfiled') === '1';
  const { data, error, loading } = useLoad(async () => {
    const docs = await listDocuments();
    let unfiledDocs: Set<string> | null = null;
    if (unfiledOnly) {
      const { data: rows } = await supabase.from('tayad_sections').select('document_id').is('topic_id', null);
      unfiledDocs = new Set((rows ?? []).map((r: { document_id: string }) => r.document_id));
    }
    return unfiledDocs ? docs.filter((d) => unfiledDocs!.has(d.id)) : docs;
  }, [unfiledOnly]);
  const [rot, setRot] = useState<Rotation | 'all' | 'none'>('all');
  const docs = (data ?? []).filter((d) => rot === 'all' || (rot === 'none' ? !d.rotation : d.rotation === rot));

  return (
    <>
      <Head
        eyebrow={unfiledOnly ? 'Needs filing' : 'Library'}
        title={unfiledOnly ? 'Unfiled notes' : 'Documents'}
        sub={unfiledOnly ? 'Open a document and choose a topic for each unfiled section.' : `${data?.length ?? 0} imported`}
      >
        <Link to="/import" className="btn small primary">Import more</Link>
      </Head>
      <div className="tabs" style={{ marginBottom: 16 }}>
        {(['all', ...ROTATIONS.map((r) => r.id), 'none'] as const).map((r) => (
          <button key={r} className={r === rot ? 'on' : ''} onClick={() => setRot(r)}>
            {r === 'all' ? 'All' : r === 'none' ? 'Unsorted' : rotationName(r)}
          </button>
        ))}
      </div>
      {loading && <Loading />}
      <div className="stack">
        {docs.map((d) => (
          <Link key={d.id} to={`/doc/${d.id}`} className="list-item">
            <span style={{ flex: 1, minWidth: 0 }}>
              <strong>{d.title}</strong>
              <div className="muted small">
                {rotationName(d.rotation)} · {KINDS[d.kind]} · {d.file_type.toUpperCase()}
                {d.pages ? ` · ${d.pages} pages` : ''} · {formatDate(d.created_at)}
              </div>
            </span>
            {d.status === 'needs_ocr' && <span className="badge-draft">Needs AI</span>}
          </Link>
        ))}
        {data && !docs.length && <div className="notice">Nothing here.</div>}
      </div>
      <ErrorNote error={error} />
    </>
  );
}

export function DocumentPage() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const { topics } = useData();
  const { data, error, loading, reload } = useLoad(async () => {
    const [doc, sections] = await Promise.all([getDocument(id), sectionsForDocument(id)]);
    return { doc, sections };
  }, [id]);
  const [open, setOpen] = useState<string | null>(null);

  if (loading && !data) return <Loading />;
  const doc = data?.doc;
  if (!doc) return <p className="muted">Document not found.</p>;

  const fileAll = async (topicId: string | null) => {
    if (!topicId || !confirm('File every section of this document under that topic?')) return;
    for (const s of data!.sections) await updateSection(s.id, { topic_id: topicId });
    await updateDocument(doc.id, { topic_id: topicId });
    reload();
  };

  return (
    <>
      <Head
        eyebrow={`${KINDS[doc.kind]} · ${doc.file_type.toUpperCase()}${doc.pages ? ` · ${doc.pages} pages` : ''}`}
        title={doc.title}
        sub={doc.folder ? `From ${doc.folder}/${doc.file_name}` : doc.file_name ?? undefined}
      />
      {doc.status === 'needs_ocr' && (
        <div className="notice" style={{ marginBottom: 16 }}>
          This is a scan or photo, so its text needs the free AI helper to read. Set it up in Settings, then import the same file again. Tayad will recognise it and read it.
        </div>
      )}
      <div className="card grid cols-2" style={{ marginBottom: 18 }}>
        <label className="field">
          Rotation
          <select value={doc.rotation ?? ''} onChange={(e) => updateDocument(doc.id, { rotation: (e.target.value || null) as Rotation | null }).then(reload)}>
            <option value="">Unsorted</option>
            {ROTATIONS.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </label>
        <label className="field">
          Type
          <select value={doc.kind} onChange={(e) => updateDocument(doc.id, { kind: e.target.value as DocKind }).then(reload)}>
            {Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label className="field">
          File every section under…
          <TopicSelect topics={topics} value={null} rotation={doc.rotation} onChange={fileAll} />
        </label>
        <div className="field">
          &nbsp;
          <button
            className="btn"
            onClick={async () => {
              if (!confirm('Delete this document, its notes and links? Questions you made stay.')) return;
              await deleteDocument(doc.id);
              nav('/documents');
            }}
          >
            Delete document
          </button>
        </div>
      </div>

      <h2>{data!.sections.length} sections</h2>
      <div className="stack">
        {data!.sections.map((s: SectionRow) => (
          <div key={s.id} className="card">
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <button className="btn small" onClick={() => setOpen(open === s.id ? null : s.id)} style={{ flex: '1 1 200px', justifyContent: 'flex-start' }}>
                {open === s.id ? '▾' : '▸'} {s.heading ?? 'Untitled'} <span className="muted">{pages(s.page_from, s.page_to)}</span>
              </button>
              <span style={{ flex: '1 1 240px' }}>
                <TopicSelect topics={topics} value={s.topic_id} rotation={doc.rotation} onChange={(t) => updateSection(s.id, { topic_id: t }).then(reload)} />
              </span>
            </div>
            {open === s.id && (
              <div style={{ marginTop: 12 }}>
                <SafeHtml html={s.content_html} />
              </div>
            )}
          </div>
        ))}
      </div>
      <ErrorNote error={error} />
    </>
  );
}
