import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLibrary } from '../library';
import { isApp } from '../lib/native';
import { unitById } from '../lib/units';
import { toast, toastError } from './Toast';
import { Icon, plural } from './ui';

/** Picks documents from anywhere on the phone. With `unit` they go straight there; otherwise Tayad sorts them. */
export function AddFiles({ unit, className = 'btn', onAdded }: { unit?: string; className?: string; onAdded?: (ids: string[]) => void }) {
  const lib = useLibrary();
  const nav = useNavigate();
  const [busy, setBusy] = useState(false);
  if (!isApp) return null; // on a laptop the folder covers it
  const add = async () => {
    setBusy(true);
    try {
      const { ids, waiting, failed, full } = await lib.addFiles(unit);
      if (full) toast('Android limits how many single files Tayad can keep. Add their folder instead.', { bad: true });
      else if (failed) toast(`${plural(failed, 'file')} couldn't be added: the app holding ${failed === 1 ? 'it' : 'them'} won't share for good. Save to your phone first.`, { bad: true });
      if (ids.length) {
        toast(`${plural(ids.length, 'file')} added${unit ? ` to ${unitById(unit)?.name}` : ''}`);
        if (onAdded) onAdded(ids);
        else if (ids.length === 1) nav(`/read/${ids[0]}`);
      } else if (waiting) toast(`${plural(waiting, 'file')} will show up once Tayad is online`);
    } catch (e) {
      if (!(e instanceof Error && /cancel/i.test(e.message))) toastError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <button className={className} onClick={add} disabled={busy}>
      <Icon name="plus" size={16} /> {busy ? 'Adding…' : 'Add files'}
    </button>
  );
}
