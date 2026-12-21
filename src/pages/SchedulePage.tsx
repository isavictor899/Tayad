import { useEffect, useState } from 'react';
import { deleteClass, deleteReminder, getClasses, getReminders, getSettings, replaceTimetable, saveClass, saveReminder, saveSettings, type Settings } from '../lib/api';
import { isApp } from '../lib/native';
import { askForNotifications, notificationsAllowed, syncNotifications, type ClassRow, type Reminder } from '../lib/notify';
import { DAY_NAMES, readTimetable, type ClassEntry } from '../lib/timetable';
import { unitLabel } from '../lib/units';
import { ErrorNote, Head, Icon, UnitSelect } from '../components/ui';

const SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function SchedulePage() {
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [draft, setDraft] = useState<ClassEntry[] | null>(null);
  const [reading, setReading] = useState(false);
  const [editing, setEditing] = useState<Partial<ClassRow> | null>(null);
  const [newReminder, setNewReminder] = useState<Omit<Reminder, 'id'> | null>(null);

  const load = async () => {
    try {
      const [r, c, s] = await Promise.all([getReminders(), getClasses(), getSettings()]);
      setReminders(r);
      setClasses(c);
      setSettings(s);
      setAllowed(await notificationsAllowed());
      await syncNotifications(r, c, s.class_digest_time, s.notify_classes);
    } catch (e) {
      setError(e);
    }
  };
  useEffect(() => {
    load();
  }, []);

  const allow = async () => {
    setAllowed(await askForNotifications());
    await load();
  };

  const importFile = async (file: File | undefined) => {
    if (!file) return;
    setReading(true);
    setError(null);
    try {
      const found = await readTimetable(file);
      if (!found.length) setError(new Error("Couldn't find classes in that file. Add them by hand below, or send me the file so I can teach Tayad its layout."));
      else setDraft(found);
    } catch (e) {
      setError(e);
    } finally {
      setReading(false);
    }
  };

  return (
    <>
      <Head eyebrow="Schedule" title="Reading & classes" />
      <ErrorNote error={error} />
      {allowed === false && (
        <div className="card banner">
          <Icon name="bell" />
          <span style={{ flex: 1 }} className="small">
            Allow notifications so reading times ring and you get tomorrow's classes the night before.
            {isApp && ' On Android you may also be asked to allow “Alarms & reminders” so they arrive on time.'}
          </span>
          <button className="btn small primary" onClick={allow}>Allow</button>
        </div>
      )}

      <h2>Reading times</h2>
      <div className="stack">
        {reminders.map((r) => (
          <div key={r.id} className="card folder-row">
            <span className="big-time">{r.at_time}</span>
            <span style={{ flex: 1 }}>
              <strong>{r.label}</strong>
              <span className="small muted"> · {r.days.length === 7 ? 'Every day' : r.days.map((d) => SHORT[d]).join(', ')}{r.unit ? ` · ${unitLabel(r.unit)}` : ''}</span>
            </span>
            <label className="switch">
              <input type="checkbox" checked={r.enabled} onChange={async (e) => (await saveReminder({ ...r, enabled: e.target.checked }), load())} />
              <span />
            </label>
            <button className="icon-btn" aria-label="Delete" onClick={async () => (await deleteReminder(r.id), load())}>
              <Icon name="close" size={16} />
            </button>
          </div>
        ))}
        {newReminder ? (
          <div className="card stack">
            <label className="field">
              Name
              <input value={newReminder.label} onChange={(e) => setNewReminder({ ...newReminder, label: e.target.value })} />
            </label>
            <div className="field">
              Days
              <div className="chips">
                {SHORT.map((d, i) => (
                  <button key={d} type="button" className={newReminder.days.includes(i) ? 'on' : ''} onClick={() => setNewReminder({ ...newReminder, days: newReminder.days.includes(i) ? newReminder.days.filter((x) => x !== i) : [...newReminder.days, i].sort() })}>
                    {d}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid cols-2">
              <label className="field">
                Time
                <input type="time" value={newReminder.at_time} onChange={(e) => setNewReminder({ ...newReminder, at_time: e.target.value })} />
              </label>
              <label className="field">
                What to read (optional)
                <UnitSelect value={newReminder.unit} onChange={(u) => setNewReminder({ ...newReminder, unit: u })} allowNone />
              </label>
            </div>
            <div className="row">
              <button className="btn primary" disabled={!newReminder.days.length} onClick={async () => (await saveReminder(newReminder), setNewReminder(null), load(), allowed === false && allow())}>Save</button>
              <button className="btn" onClick={() => setNewReminder(null)}>Cancel</button>
            </div>
          </div>
        ) : (
          <button className="btn" onClick={() => setNewReminder({ label: 'Reading time', days: [1, 2, 3, 4, 5], at_time: '19:00', unit: null, enabled: true })}>
            <Icon name="plus" size={16} /> Add a reading time
          </button>
        )}
      </div>

      <h2>School timetable</h2>
      {settings && (
        <div className="card folder-row" style={{ marginBottom: 12 }}>
          <Icon name="bell" />
          <span style={{ flex: 1 }} className="small">Evening note listing the next day's classes</span>
          <input type="time" value={settings.class_digest_time} onChange={async (e) => (await saveSettings({ class_digest_time: e.target.value }), load())} style={{ width: 150 }} />
          <label className="switch">
            <input type="checkbox" checked={settings.notify_classes} onChange={async (e) => (await saveSettings({ notify_classes: e.target.checked }), load())} />
            <span />
          </label>
        </div>
      )}

      {draft ? (
        <div className="card stack">
          <strong>Found {draft.length} classes. Check them, then save.</strong>
          <p className="small muted" style={{ margin: 0 }}>Saving replaces the timetable you had. You can edit any class afterwards.</p>
          <ClassTable rows={draft.map((d, i) => ({ ...d, id: String(i) }))} onEdit={(c) => setDraft(draft.map((d, i) => (String(i) === c.id ? { ...d, ...c } : d)))} onDelete={(id) => setDraft(draft.filter((_, i) => String(i) !== id))} />
          <div className="row">
            <button className="btn primary" onClick={async () => (await replaceTimetable(draft), setDraft(null), load())}>Save timetable</button>
            <button className="btn" onClick={() => setDraft(null)}>Cancel</button>
          </div>
        </div>
      ) : (
        <>
          <div className="row" style={{ marginBottom: 12 }}>
            <label className="btn primary">
              {reading ? 'Reading…' : 'Import from Word or PDF'}
              <input type="file" hidden accept=".pdf,.docx" onChange={(e) => importFile(e.target.files?.[0])} />
            </label>
            <button className="btn" onClick={() => setEditing({ day: 1, starts: '08:00', ends: '10:00', title: '', venue: '', lecturer: '' })}>
              <Icon name="plus" size={16} /> Add a class
            </button>
          </div>
          {classes.length ? (
            <ClassTable rows={classes} onEdit={(c) => setEditing(c)} onDelete={async (id) => (await deleteClass(id), load())} />
          ) : (
            <p className="muted small">No timetable yet.</p>
          )}
        </>
      )}

      {editing && (
        <div className="sheet-backdrop" onClick={() => setEditing(null)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <strong>{editing.id ? 'Edit class' : 'Add a class'}</strong>
            <label className="field">
              Class
              <input value={editing.title ?? ''} onChange={(e) => setEditing({ ...editing, title: e.target.value })} placeholder="e.g. Surgery – Breast disease" />
            </label>
            <div className="grid cols-3">
              <label className="field">
                Day
                <select value={editing.day} onChange={(e) => setEditing({ ...editing, day: Number(e.target.value) })}>
                  {DAY_NAMES.map((d, i) => (
                    <option key={d} value={i}>{d}</option>
                  ))}
                </select>
              </label>
              <label className="field">
                Starts
                <input type="time" value={editing.starts ?? ''} onChange={(e) => setEditing({ ...editing, starts: e.target.value })} />
              </label>
              <label className="field">
                Ends
                <input type="time" value={editing.ends ?? ''} onChange={(e) => setEditing({ ...editing, ends: e.target.value || null })} />
              </label>
            </div>
            <div className="grid cols-2">
              <label className="field">
                Venue
                <input value={editing.venue ?? ''} onChange={(e) => setEditing({ ...editing, venue: e.target.value })} />
              </label>
              <label className="field">
                Lecturer
                <input value={editing.lecturer ?? ''} onChange={(e) => setEditing({ ...editing, lecturer: e.target.value })} />
              </label>
            </div>
            <button
              className="btn primary block"
              disabled={!editing.title?.trim() || !editing.starts}
              onClick={async () => {
                const c = editing as ClassRow;
                await saveClass({ id: c.id && c.id.length > 8 ? c.id : undefined, day: c.day, starts: c.starts, ends: c.ends || null, title: c.title.trim(), venue: c.venue?.trim() || null, lecturer: c.lecturer?.trim() || null });
                setEditing(null);
                load();
              }}
            >
              Save
            </button>
          </div>
        </div>
      )}
    </>
  );
}

function ClassTable({ rows, onEdit, onDelete }: { rows: ClassRow[]; onEdit: (c: ClassRow) => void; onDelete: (id: string) => void }) {
  return (
    <div className="stack">
      {DAY_NAMES.map((name, d) => {
        const list = rows.filter((r) => r.day === d).sort((a, b) => a.starts.localeCompare(b.starts));
        if (!list.length) return null;
        return (
          <div key={d} className="card">
            <strong>{name}</strong>
            <ul className="classes">
              {list.map((c) => (
                <li key={c.id}>
                  <span className="class-time">{c.starts}{c.ends ? `–${c.ends}` : ''}</span>
                  <span style={{ flex: 1 }}>
                    <strong>{c.title}</strong>
                    {(c.venue || c.lecturer) && <span className="muted small"> {[c.venue, c.lecturer].filter(Boolean).join(' · ')}</span>}
                  </span>
                  <button className="icon-btn" aria-label="Edit" onClick={() => onEdit(c)}>
                    <Icon name="edit" size={16} />
                  </button>
                  <button className="icon-btn" aria-label="Delete" onClick={() => onDelete(c.id)}>
                    <Icon name="close" size={16} />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
