import { useEffect, useState } from 'react';
import type { FileReader } from '../../lib/files';

export function ImageView({ reader, type, onError }: { reader: FileReader; type: string; onError: (e: unknown) => void }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let u: string | null = null;
    reader
      .blob(type)
      .then((b) => setUrl((u = URL.createObjectURL(b))))
      .catch(onError);
    return () => {
      if (u) URL.revokeObjectURL(u);
    };
  }, [reader, type]); // eslint-disable-line react-hooks/exhaustive-deps
  return url ? <img className="image-view" src={url} alt="" /> : <div className="viewer-loading">Opening…</div>;
}
