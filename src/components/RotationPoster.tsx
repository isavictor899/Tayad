import { useLibrary } from '../library';
import { rotationOf, unitById } from '../lib/units';
import { CoverArt } from './CoverArt';
import { Go, plural } from './ui';

/** A rotation as a poster: its colour, its picture, its name. */
export function RotationPoster({ id }: { id: string }) {
  const lib = useLibrary();
  const files = lib.files.filter((f) => f.section === 'notes' && rotationOf(f.unit)?.id === id);
  const done = files.filter((f) => lib.progress.get(f.id)?.status === 'done').length;
  return (
    <Go to={`/unit/${id}`} className={`poster rot-${id}`}>
      <span className="poster-art" data-art>
        <CoverArt unit={id} bare />
      </span>
      <strong>{unitById(id)?.name}</strong>
      <span>{files.length ? (done ? `${done} of ${files.length} finished` : plural(files.length, 'file')) : 'Empty'}</span>
    </Go>
  );
}
